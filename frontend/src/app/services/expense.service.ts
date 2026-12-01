import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, Subject, catchError, map, of, tap } from 'rxjs';
import { BankAccount, Category, Expense, FixedExpense, ReceiptScan, SavingsBalance, SavingsEntry, Subcategory, Summary, TransferRequest } from '../models/expense.model';
import { environment } from '../../environments/environment';

const API = environment.apiUrl;

@Injectable({ providedIn: 'root' })
export class ExpenseService {
  private readonly http = inject(HttpClient);
  private readonly refreshSubject = new Subject<void>();
  readonly onRefresh$ = this.refreshSubject.asObservable();

  private readonly categoriesSubject = new BehaviorSubject<Category[]>([]);
  readonly categories$ = this.categoriesSubject.asObservable();

  get categories(): Category[] { return this.categoriesSubject.value; }

  private readonly periodSubject = new BehaviorSubject<{ month: number; year: number }>({
    month: new Date().getMonth() + 1,
    year:  new Date().getFullYear(),
  });
  readonly period$ = this.periodSubject.asObservable();

  get currentPeriod() { return this.periodSubject.value; }

  setPeriod(month: number, year: number) {
    this.periodSubject.next({ month, year });
  }

  notifyRefresh() {
    this.refreshSubject.next();
  }

  // ── Actual Expenses ────────────────────────────────────────────────────────

  getAll(month?: number, year?: number): Observable<Expense[]> {
    const params: Record<string, string> = {};
    if (month !== undefined) params['month'] = String(month);
    if (year  !== undefined) params['year']  = String(year);
    return this.http.get<Expense[]>(`${API}/expenses`, { params })
      .pipe(catchError(() => of<Expense[]>([])));
  }

  getByDateRange(startDate: string, endDate: string): Observable<Expense[]> {
    return this.http.get<Expense[]>(`${API}/expenses`, { params: { startDate, endDate } })
      .pipe(catchError(() => of<Expense[]>([])));
  }

  getSummary(month?: number, year?: number, toDate?: string): Observable<Summary> {
    const params: Record<string, string> = {};
    if (month  !== undefined) params['month']  = String(month);
    if (year   !== undefined) params['year']   = String(year);
    if (toDate !== undefined) params['toDate'] = toDate;
    return this.http.get<Summary>(`${API}/expenses/summary`, { params })
      .pipe(catchError(() => of<Summary>({ total: 0, count: 0, categoryBreakdown: {}, subcategoryBreakdown: {}, titleBreakdown: {} })));
  }

  create(expense: Expense): Observable<Expense> {
    return this.http.post<Expense>(`${API}/expenses`, expense);
  }

  update(id: number, expense: Expense): Observable<Expense> {
    return this.http.put<Expense>(`${API}/expenses/${id}`, expense);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${API}/expenses/${id}`);
  }

  // Receipts aren't included in expense lists (too large) — load one on demand
  getImage(id: number): Observable<string | null> {
    return this.http.get<{ imageData: string }>(`${API}/expenses/${id}/image`).pipe(
      map(r => r.imageData),
      catchError(() => of(null)),
    );
  }

  // Reads a receipt photo and suggests form values; nothing is saved
  scanReceipt(imageData: string): Observable<ReceiptScan> {
    return this.http.post<ReceiptScan>(`${API}/expenses/scan-receipt`, { imageData });
  }

  addTag(ids: number[], tag: string): Observable<void> {
    return this.http.patch<void>(`${API}/expenses/bulk-tag`, { ids, tag });
  }

  removeTag(ids: number[], tag: string): Observable<void> {
    return this.http.patch<void>(`${API}/expenses/bulk-untag`, { ids, tag });
  }

  getTags(): Observable<string[]> {
    return this.http.get<string[]>(`${API}/expenses/tags`).pipe(
      catchError(() => of<string[]>([])),
    );
  }

  // ── Fixed Expenses ─────────────────────────────────────────────────────────

  getFixedExpenses(): Observable<FixedExpense[]> {
    return this.http.get<FixedExpense[]>(`${API}/fixed-expenses`)
      .pipe(catchError(() => of<FixedExpense[]>([])));
  }

  getFixedEntries(month: number, year: number): Observable<Expense[]> {
    return this.http.get<Expense[]>(`${API}/expenses/fixed-entries`, {
      params: { month: String(month), year: String(year) },
    }).pipe(catchError(() => of<Expense[]>([])));
  }

  createFixedExpense(expense: FixedExpense): Observable<FixedExpense> {
    return this.http.post<FixedExpense>(`${API}/fixed-expenses`, expense);
  }

  updateFixedExpense(id: number, expense: FixedExpense): Observable<FixedExpense> {
    return this.http.put<FixedExpense>(`${API}/fixed-expenses/${id}`, expense);
  }

  deleteFixedExpense(id: number): Observable<void> {
    return this.http.delete<void>(`${API}/fixed-expenses/${id}`);
  }

  // ── Bank Accounts & Savings ────────────────────────────────────────────────

  getBankAccounts(): Observable<BankAccount[]> {
    return this.http.get<BankAccount[]>(`${API}/bank-accounts`)
      .pipe(catchError(() => of<BankAccount[]>([])));
  }

  createBankAccount(account: BankAccount): Observable<BankAccount> {
    return this.http.post<BankAccount>(`${API}/bank-accounts`, account);
  }

  updateBankAccount(id: number, account: BankAccount): Observable<BankAccount> {
    return this.http.put<BankAccount>(`${API}/bank-accounts/${id}`, account);
  }

  deleteBankAccount(id: number): Observable<void> {
    return this.http.delete<void>(`${API}/bank-accounts/${id}`);
  }

  addBankAccountTag(ids: number[], tag: string): Observable<void> {
    return this.http.patch<void>(`${API}/bank-accounts/bulk-tag`, { ids, tag });
  }

  removeBankAccountTag(ids: number[], tag: string): Observable<void> {
    return this.http.patch<void>(`${API}/bank-accounts/bulk-untag`, { ids, tag });
  }

  getBankAccountTags(): Observable<string[]> {
    return this.http.get<string[]>(`${API}/bank-accounts/tags`).pipe(
      catchError(() => of<string[]>([])),
    );
  }

  getSavings(month: number, year: number): Observable<SavingsEntry[]> {
    return this.http.get<SavingsEntry[]>(`${API}/savings`, { params: { month: String(month), year: String(year) } })
      .pipe(catchError(() => of<SavingsEntry[]>([])));
  }

  getSavingsBalances(month: number, year: number): Observable<SavingsBalance[]> {
    return this.http.get<SavingsBalance[]>(`${API}/savings/balances`, { params: { month: String(month), year: String(year) } })
      .pipe(catchError(() => of<SavingsBalance[]>([])));
  }

  addSavingsEntry(entry: SavingsEntry): Observable<SavingsEntry> {
    return this.http.post<SavingsEntry>(`${API}/savings`, entry);
  }

  transferSavings(request: TransferRequest): Observable<void> {
    return this.http.post<void>(`${API}/savings/transfer`, request);
  }

  deleteSavingsEntry(id: number): Observable<void> {
    return this.http.delete<void>(`${API}/savings/${id}`);
  }

  // ── Categories ─────────────────────────────────────────────────────────────

  loadCategories(): Observable<Category[]> {
    return this.http.get<Category[]>(`${API}/categories`).pipe(
      tap(cats => this.categoriesSubject.next(cats)),
      catchError(() => of<Category[]>([])),
    );
  }

  createCategory(category: Omit<Category, 'id' | 'value'>): Observable<Category> {
    return this.http.post<Category>(`${API}/categories`, category).pipe(
      tap(() => this.loadCategories().subscribe()),
    );
  }

  updateCategory(id: number, category: Omit<Category, 'id' | 'value' | 'isShared'>): Observable<Category> {
    return this.http.put<Category>(`${API}/categories/${id}`, category).pipe(
      tap(() => this.loadCategories().subscribe()),
    );
  }

  deleteCategory(id: number): Observable<void> {
    return this.http.delete<void>(`${API}/categories/${id}`).pipe(
      tap(() => this.loadCategories().subscribe()),
    );
  }

  getCategoryByValue(value: string): Category | undefined {
    return this.categoriesSubject.value.find(c => c.value === value);
  }

  // ── Subcategories ──────────────────────────────────────────────────────────

  getSubcategories(categoryValue: string): Observable<string[]> {
    return this.http.get<Subcategory[]>(`${API}/subcategories`, { params: { category: categoryValue } }).pipe(
      map(items => items.map(s => s.name)),
      catchError(() => of<string[]>([])),
    );
  }

  sendTestNotification(): Observable<void> {
    return this.http.post<void>(`${API}/push/test`, {});
  }

  getSubcategoriesFull(categoryValue: string): Observable<Subcategory[]> {
    return this.http.get<Subcategory[]>(`${API}/subcategories`, { params: { category: categoryValue } }).pipe(
      catchError(() => of<Subcategory[]>([])),
    );
  }

  addSubcategory(categoryValue: string, name: string): Observable<Subcategory> {
    return this.http.post<Subcategory>(`${API}/subcategories`, { categoryValue, name });
  }

  deleteSubcategory(id: number): Observable<void> {
    return this.http.delete<void>(`${API}/subcategories/${id}`);
  }
}
