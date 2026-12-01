package com.expensetracker.service;

import com.expensetracker.dto.ReceiptScanResult;
import com.expensetracker.model.GroupCategory;
import com.expensetracker.model.GroupSubcategory;
import com.expensetracker.repository.GroupCategoryRepository;
import com.expensetracker.repository.GroupSubcategoryRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads a receipt photo with Claude and proposes values for the Add Expense form. The model is
 * only ever shown this group's own categories and stores, and its answer is checked against them,
 * so the form never gets a category or store that isn't in the dropdowns.
 */
@Service
public class ReceiptScanService {

    private static final Logger log = LoggerFactory.getLogger(ReceiptScanService.class);

    private static final String API_URL   = "https://api.anthropic.com/v1/messages";
    private static final String TOOL_NAME = "record_receipt";
    private static final String REFUNDS   = "Refunds & Credits"; // see SubcategoryController
    private static final Pattern DATA_URL = Pattern.compile("^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$", Pattern.DOTALL);
    // Lambda's own timeout is 30 s — fail with a clear message before it cuts the request off
    private static final Duration TIMEOUT = Duration.ofSeconds(24);

    /** Thrown with a message that is safe to show the user. */
    public static class ScanException extends RuntimeException {
        public ScanException(String message) { super(message); }
    }

    private final GroupCategoryRepository    categoryRepo;
    private final GroupSubcategoryRepository subcategoryRepo;
    private final ObjectMapper               mapper = new ObjectMapper();
    private final HttpClient                 http   = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    private final String apiKey;
    private final String model;

    public ReceiptScanService(GroupCategoryRepository categoryRepo,
                              GroupSubcategoryRepository subcategoryRepo,
                              @Value("${anthropic.api.key:}") String apiKey,
                              @Value("${anthropic.model:claude-haiku-5-5}") String model) {
        this.categoryRepo    = categoryRepo;
        this.subcategoryRepo = subcategoryRepo;
        this.apiKey          = apiKey == null ? "" : apiKey.trim();
        this.model           = model;
    }

    public boolean isConfigured() { return !apiKey.isEmpty(); }

    public ReceiptScanResult scan(Long groupId, String imageDataUrl) {
        if (!isConfigured()) {
            throw new ScanException("Receipt scanning isn't set up yet (missing API key).");
        }
        Matcher m = DATA_URL.matcher(imageDataUrl == null ? "" : imageDataUrl.trim());
        if (!m.matches()) throw new ScanException("That doesn't look like an image.");
        String mediaType = m.group(1);
        String base64    = m.group(2);

        // Spending categories only — a receipt is never income
        List<GroupCategory> categories = categoryRepo.findByGroupId(groupId).stream()
            .filter(c -> !c.getIsIncome()).toList();
        if (categories.isEmpty()) throw new ScanException("Add a category first, then scan a receipt.");

        Map<String, List<String>> subsByCategory = new LinkedHashMap<>();
        categories.forEach(c -> subsByCategory.put(c.getValue(), new ArrayList<>()));
        for (GroupSubcategory gs : subcategoryRepo.findByGroupId(groupId)) {
            List<String> list = subsByCategory.get(gs.getCategoryValue());
            if (list != null) list.add(gs.getName());
        }

        JsonNode toolInput = callClaude(buildRequest(mediaType, base64, categories, subsByCategory));
        return validate(toolInput, categories, subsByCategory);
    }

    // ── Request ────────────────────────────────────────────────────────────────

    private String buildRequest(String mediaType, String base64, List<GroupCategory> categories,
                                Map<String, List<String>> subsByCategory) {
        StringBuilder catalog = new StringBuilder();
        for (GroupCategory c : categories) {
            catalog.append("- ").append(c.getValue()).append(" (").append(c.getLabel()).append(")");
            List<String> subs = subsByCategory.get(c.getValue());
            catalog.append(subs.isEmpty() ? "" : ": stores/subcategories = " + String.join(" | ", subs)).append('\n');
        }

        String prompt = """
            This is a photo of a receipt for a household expense tracker. Read it and call %s.

            Today is %s.

            Fields:
            - title: the merchant's common name, tidied up (e.g. "Walmart", not "WAL-MART SUPERCENTER #3041"). Max 100 chars.
            - amount: the final TOTAL actually charged, after tax and discounts, as a plain number. Not the subtotal, not the amount tendered, not the change.
            - date: the purchase date as YYYY-MM-DD. If the year has two digits, assume the current century. Omit if you cannot read it.
            - category: the category value that best fits what was bought. Decide from the ITEMS, not just the merchant: for a store that sells many things (Walmart, Costco, Amazon), groceries-type items point to the grocery category, clothing/electronics/household goods to shopping, and so on. For a mixed receipt, choose the category with the largest share of the spend.
            - subcategory: ONLY if the merchant matches one of the listed stores/subcategories for the chosen category (spelling differences are fine, e.g. "WAL-MART" matches "Walmart"). Copy the listed spelling exactly. Otherwise omit it. If the receipt is a refund or return, use "%s".
            - notes: one short line (max 200 chars) of useful extra detail that doesn't fit elsewhere, such as the main items, the tax amount, tip, or that the card was a particular type. Omit if there is nothing worth noting.
            - confidence: "high" if the total and merchant are clearly legible, "medium" if you had to guess one of them, "low" if the image is blurry, cropped, or not a receipt.

            Categories available (use the value before the parentheses):
            %s
            If the image is not a receipt, still call the tool with confidence "low" and your best guess; leave out anything you cannot read rather than inventing it.
            """.formatted(TOOL_NAME, LocalDate.now(), REFUNDS, catalog);

        ObjectNode props = mapper.createObjectNode();
        props.putObject("title").put("type", "string");
        props.putObject("amount").put("type", "number");
        props.putObject("date").put("type", "string").put("description", "YYYY-MM-DD");
        ObjectNode cat = props.putObject("category").put("type", "string");
        ArrayNode enumVals = cat.putArray("enum");
        categories.forEach(c -> enumVals.add(c.getValue()));
        props.putObject("subcategory").put("type", "string");
        props.putObject("notes").put("type", "string");
        props.putObject("confidence").put("type", "string").putArray("enum").add("high").add("medium").add("low");

        ObjectNode root = mapper.createObjectNode();
        root.put("model", model);
        root.put("max_tokens", 600);

        ObjectNode tool = root.putArray("tools").addObject();
        tool.put("name", TOOL_NAME);
        tool.put("description", "Record the fields read from the receipt.");
        ObjectNode schema = tool.putObject("input_schema");
        schema.put("type", "object");
        schema.set("properties", props);
        schema.putArray("required").add("title").add("amount").add("category").add("confidence");
        root.putObject("tool_choice").put("type", "tool").put("name", TOOL_NAME);

        ArrayNode content = root.putArray("messages").addObject().put("role", "user").putArray("content");
        ObjectNode source = content.addObject().put("type", "image").putObject("source");
        source.put("type", "base64").put("media_type", mediaType).put("data", base64);
        content.addObject().put("type", "text").put("text", prompt);

        return root.toString();
    }

    private JsonNode callClaude(String body) {
        HttpResponse<String> res;
        try {
            res = http.send(HttpRequest.newBuilder(URI.create(API_URL))
                .timeout(TIMEOUT)
                .header("content-type", "application/json")
                .header("x-api-key", apiKey)
                .header("anthropic-version", "2023-06-01")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build(), HttpResponse.BodyHandlers.ofString());
        } catch (java.net.http.HttpTimeoutException e) {
            throw new ScanException("Reading the receipt took too long. Please try again.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ScanException("Reading the receipt was interrupted. Please try again.");
        } catch (Exception e) {
            log.warn("Receipt scan: request failed: {}", e.toString());
            throw new ScanException("Couldn't reach the receipt reader. Please try again.");
        }

        if (res.statusCode() != 200) {
            // The body can echo request details — log it, never return it
            log.warn("Receipt scan: Anthropic API returned {}: {}", res.statusCode(), res.body());
            throw new ScanException(res.statusCode() == 429
                ? "Too many scans right now. Wait a moment and try again."
                : "Couldn't read that receipt. You can fill the form in by hand.");
        }

        try {
            for (JsonNode block : mapper.readTree(res.body()).path("content")) {
                if ("tool_use".equals(block.path("type").asText()) && TOOL_NAME.equals(block.path("name").asText())) {
                    return block.path("input");
                }
            }
        } catch (Exception e) {
            log.warn("Receipt scan: unreadable response: {}", e.toString());
        }
        throw new ScanException("Couldn't read that receipt. You can fill the form in by hand.");
    }

    // ── Response checking ──────────────────────────────────────────────────────

    /** Keeps only what is valid for the form; anything else is left null so the form keeps its default. */
    private ReceiptScanResult validate(JsonNode in, List<GroupCategory> categories,
                                       Map<String, List<String>> subsByCategory) {
        ReceiptScanResult out = new ReceiptScanResult();

        String title = in.path("title").asText("").trim();
        if (!title.isEmpty()) out.setTitle(truncate(title, 100));

        JsonNode amt = in.path("amount");
        if (amt.isNumber() && amt.decimalValue().compareTo(BigDecimal.ZERO) > 0
                && amt.decimalValue().compareTo(new BigDecimal("9999999999")) < 0) {
            out.setAmount(amt.decimalValue().setScale(2, RoundingMode.HALF_UP));
        }

        try {
            LocalDate d = LocalDate.parse(in.path("date").asText(""));
            // A receipt can't be from the future (one day of slack for time zones)
            if (!d.isAfter(LocalDate.now().plusDays(1))) out.setDate(d);
        } catch (Exception ignored) { /* leave unset */ }

        String catValue = in.path("category").asText("");
        categories.stream().filter(c -> c.getValue().equals(catValue)).findFirst().ifPresent(c -> {
            out.setCategory(c.getValue());
            String sub = in.path("subcategory").asText("").trim();
            if (REFUNDS.equalsIgnoreCase(sub)) {
                out.setSubcategory(REFUNDS);
            } else if (!sub.isEmpty()) {
                subsByCategory.get(c.getValue()).stream()
                    .filter(s -> s.equalsIgnoreCase(sub)).findFirst().ifPresent(out::setSubcategory);
            }
        });

        String notes = in.path("notes").asText("").trim();
        if (!notes.isEmpty()) out.setNotes(truncate(notes, 255));

        String conf = in.path("confidence").asText("medium");
        out.setConfidence(Set.of("high", "medium", "low").contains(conf) ? conf : "medium");
        return out;
    }

    private static String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max - 1).trim() + "…";
    }
}
