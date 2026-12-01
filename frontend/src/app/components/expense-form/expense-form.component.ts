import { Component, inject, OnInit } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { AsyncPipe } from '@angular/common';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject, Observable, combineLatest } from 'rxjs';
import { map, startWith } from 'rxjs/operators';
import { ExpenseService } from '../../services/expense.service';
import { Category, Expense, ReceiptScan } from '../../models/expense.model';

@Component({
  selector: 'app-expense-form',
  providers: [provideNativeDateAdapter()],
  imports: [
    AsyncPipe, ReactiveFormsModule,
    MatDialogModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, MatAutocompleteModule, MatDatepickerModule,
    MatButtonModule, MatIconModule, MatMenuModule, MatProgressSpinnerModule,
  ],
  templateUrl: './expense-form.component.html',
  styleUrl: './expense-form.component.scss',
})
export class ExpenseFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly expenseService = inject(ExpenseService);
  private readonly dialogRef = inject(MatDialogRef<ExpenseFormComponent>);
  private readonly snackBar = inject(MatSnackBar);
  readonly data: Expense | null = inject(MAT_DIALOG_DATA, { optional: true });

  categories: Category[] = [];
  isEditing = false;
  saving = false;
  loadingImage = false;
  scanning = false;
  private scanSeq = 0;
  // Only send imageData on update when the user changed it; omitted = keep the stored receipt
  private imageChanged = false;
  readonly isAndroid = /Android/i.test(navigator.userAgent);

  private readonly subcategoriesSubject = new BehaviorSubject<string[]>([]);
  filteredSuggestions$!: Observable<string[]>;

  form = this.fb.group({
    category:    ['FOOD', Validators.required],
    title:       ['', [Validators.required, Validators.maxLength(100)]],
    amount:      [null as number | null, [Validators.required, Validators.min(0.01)]],
    subcategory: ['' as string | null],
    date:        [new Date(), Validators.required],
    notes:       [''],
    imageData:   ['' as string | null],
  });

  ngOnInit() {
    // Filtered suggestions react to both title input and subcategory list changes
    this.filteredSuggestions$ = combineLatest([
      this.form.get('title')!.valueChanges.pipe(startWith(this.form.get('title')!.value ?? '')),
      this.subcategoriesSubject,
    ]).pipe(
      map(([typed, subs]) => {
        const lower = (typed ?? '').toLowerCase().trim();
        if (!lower) return subs;
        return subs.filter(s => s.toLowerCase().includes(lower));
      })
    );

    this.expenseService.loadCategories().subscribe(cats => {
      this.categories = cats;
      if (!this.isEditing && cats.length > 0) {
        this.form.patchValue({ category: cats[0].value });
        this.loadSubcategories(cats[0].value);
      }
    });

    this.form.get('category')!.valueChanges.subscribe(val => {
      if (val) {
        this.form.patchValue({ subcategory: null }, { emitEvent: false });
        this.loadSubcategories(val);
      }
    });

    if (this.data) {
      this.isEditing = true;
      this.form.patchValue({
        ...this.data,
        date: new Date(this.data.date + 'T00:00:00'),
        subcategory: this.data.subcategory ?? null,
        imageData: null,
      });
      if (this.data.category) {
        this.loadSubcategories(this.data.category);
      }
      if (this.data.hasImage) {
        this.loadingImage = true;
        this.expenseService.getImage(this.data.id!).subscribe(img => {
          this.loadingImage = false;
          if (!this.imageChanged) this.form.patchValue({ imageData: img });
        });
      }
    }
  }

  private loadSubcategories(categoryValue: string) {
    this.expenseService.getSubcategories(categoryValue).subscribe(subs => {
      this.subcategoriesSubject.next(subs);
    });
  }

  onSuggestionSelected(event: MatAutocompleteSelectedEvent) {
    this.form.patchValue({ subcategory: event.option.value }, { emitEvent: false });
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // allow picking the same file again
    if (!file) return;
    // "Choose File" accepts any type so Android opens its file browser; only images can be attached
    if (!file.type.startsWith('image/')) {
      this.snackBar.open('Please choose an image file.', 'OK', { duration: 3000 });
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        this.form.patchValue({ imageData: this.resize(img, 1024, 0.75) });
        this.imageChanged = true;
        // A new expense is filled in from the photo; editing never overwrites what's already saved
        if (!this.isEditing) this.scanReceipt(this.resize(img, 1600, 0.85));
      };
      img.src = e.target!.result as string;
    };
    reader.readAsDataURL(file);
  }

  // Scales so the longest side is at most maxSide — tall receipts need the height to stay legible
  private resize(img: HTMLImageElement, maxSide: number, quality: number): string {
    const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width  = Math.round(img.width  * ratio);
    canvas.height = Math.round(img.height * ratio);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  }

  private scanReceipt(imageData: string) {
    const scanId = ++this.scanSeq;
    this.scanning = true;
    this.expenseService.scanReceipt(imageData).subscribe({
      next: (r) => {
        if (scanId !== this.scanSeq) return; // receipt was replaced or removed meanwhile
        this.scanning = false;
        this.applyScan(r);
      },
      error: (err) => {
        if (scanId !== this.scanSeq) return;
        this.scanning = false;
        const msg = err?.error?.error ?? "Couldn't read that receipt. You can fill the form in by hand.";
        this.snackBar.open(msg, 'OK', { duration: 5000 });
      },
    });
  }

  private applyScan(r: ReceiptScan) {
    const patch: Record<string, unknown> = {};
    if (r.title)  patch['title']  = r.title;
    if (r.amount) patch['amount'] = r.amount;
    if (r.date)   patch['date']   = new Date(r.date + 'T00:00:00');
    if (r.notes) {
      const existing = (this.form.value.notes ?? '').trim();
      patch['notes'] = existing ? `${existing}\n${r.notes}` : r.notes;
    }
    // Changing the category clears the subcategory, so set the store afterwards
    if (r.category && r.category !== this.form.value.category) {
      this.form.patchValue({ category: r.category });
    }
    this.form.patchValue(patch);
    if (r.subcategory) this.form.patchValue({ subcategory: r.subcategory }, { emitEvent: false });

    const filled = Object.keys(patch).length > 0 || !!r.category;
    this.snackBar.open(
      !filled ? "Couldn't read anything from that photo. You can fill the form in by hand."
      : r.confidence === 'low' ? 'Filled in what I could, but the photo was hard to read. Please check everything.'
      : 'Filled in from your receipt. Please check it before saving.',
      'OK', { duration: 5000 });
  }

  removeImage() {
    this.scanSeq++; // drop any scan still in flight
    this.scanning = false;
    this.form.patchValue({ imageData: null });
    this.imageChanged = true;
  }

  save() {
    if (this.form.invalid) return;
    this.saving = true;
    const v = this.form.value;
    const d = v.date as Date;
    const expense: Expense = {
      title:       v.title!,
      amount:      v.amount!,
      category:    v.category!,
      subcategory: v.subcategory || undefined,
      date:        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      notes:       v.notes || undefined,
      imageData:   !this.isEditing ? (v.imageData || undefined)
                 : this.imageChanged ? (v.imageData || '')   // '' tells the API to remove it
                 : undefined,
    };

    const op = this.isEditing
      ? this.expenseService.update(this.data!.id!, expense)
      : this.expenseService.create(expense);

    op.subscribe({
      next: () => {
        this.snackBar.open(this.isEditing ? 'Expense updated!' : 'Expense added!', 'OK', { duration: 3000 });
        this.dialogRef.close(true);
      },
      error: () => {
        this.snackBar.open('Failed to save. Is the backend running?', 'OK', { duration: 4000 });
        this.saving = false;
      },
    });
  }

  cancel() {
    this.dialogRef.close(false);
  }
}
