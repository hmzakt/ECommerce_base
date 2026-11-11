"use client";

import { useState, useEffect, useRef } from "react";
import {
  bulkImportProductsApi,
  getAdminCategoriesApi,
  AdminCategory,
  BulkImportResponse,
} from "@/lib/api/admin";

interface ProductImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  accessToken: string;
}

export function ProductImportModal({
  isOpen,
  onClose,
  onSuccess,
  accessToken,
}: ProductImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form states
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [categoryId, setCategoryId] = useState<string>("");
  const [defaultPrice, setDefaultPrice] = useState<string>("");
  const [defaultComparePrice, setDefaultComparePrice] = useState<string>("");
  const [defaultCostPrice, setDefaultCostPrice] = useState<string>("");
  const [defaultBrand, setDefaultBrand] = useState<string>("");
  const [isActive, setIsActive] = useState<boolean>(true);
  const [isFeatured, setIsFeatured] = useState<boolean>(false);
  const [duplicateStrategy, setDuplicateStrategy] = useState<"skip" | "update">("skip");

  // Execution states
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [importResult, setImportResult] = useState<BulkImportResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [expandedFileIdx, setExpandedFileIdx] = useState<number | null>(null);

  // Fetch available categories for the dropdown
  useEffect(() => {
    if (!isOpen || !accessToken) return;

    let isMounted = true;
    getAdminCategoriesApi(accessToken)
      .then((res) => {
        if (isMounted && res.categories) {
          setCategories(res.categories);
        }
      })
      .catch((err) => {
        console.error("Failed to load categories for import modal:", err);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, accessToken]);

  // Reset modal state when closed
  const handleClose = () => {
    if (isSubmitting) return; // Prevent closing mid-upload
    setSelectedFiles([]);
    setImportResult(null);
    setErrorMessage(null);
    setExpandedFileIdx(null);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const incoming = Array.from(e.target.files);
      const validFiles = incoming.filter((f) =>
        /\.(xlsx|xls)$/i.test(f.name)
      );

      setSelectedFiles((prev) => {
        const combined = [...prev, ...validFiles];
        return combined.slice(0, 10); // Cap at 10 files
      });
    }
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      setErrorMessage("Please select at least one .xlsx or .xls file to import.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setImportResult(null);

    try {
      const formData = new FormData();
      selectedFiles.forEach((file) => {
        formData.append("files", file);
      });

      if (categoryId) formData.append("categoryId", categoryId);
      if (defaultPrice) formData.append("price", defaultPrice);
      if (defaultComparePrice) formData.append("comparePrice", defaultComparePrice);
      if (defaultCostPrice) formData.append("costPrice", defaultCostPrice);
      if (defaultBrand) formData.append("brand", defaultBrand);
      formData.append("isActive", String(isActive));
      formData.append("isFeatured", String(isFeatured));
      formData.append("duplicateStrategy", duplicateStrategy);

      const result = await bulkImportProductsApi(accessToken, formData);
      setImportResult(result);
      onSuccess(); // Refresh table in background
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to process Excel import.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-[#121212] border border-white/10 rounded-2xl p-6 sm:p-8 shadow-2xl text-white my-8 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-white/10">
          <div>
            <h2 className="text-xl font-semibold">Bulk Import Products</h2>
            <p className="text-xs text-white/50 mt-1">
              Upload single-sheet Excel files (.xlsx, .xls) from any vendor or marketplace. Images are automatically saved to Cloudinary.
            </p>
          </div>
          <button
            onClick={handleClose}
            disabled={isSubmitting}
            className="text-white/40 hover:text-white transition-colors p-1"
          >
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto py-5 space-y-6 pr-1 custom-scrollbar">
          {/* Template Download Pill */}
          <div className="flex items-center justify-between p-3.5 bg-white/[0.03] border border-white/10 rounded-xl">
            <div>
              <p className="text-sm font-medium text-white/90">Need a sample structure?</p>
              <p className="text-xs text-white/40">Includes all accepted column headers and 2 example products.</p>
            </div>
            <a
              href="/templates/products_import_template.xlsx"
              download="products_import_template.xlsx"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 border border-white/15 rounded-lg text-xs font-medium text-white transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Download Template (.xlsx)
            </a>
          </div>

          {/* Results View (After Import Completes) */}
          {importResult ? (
            <div className="space-y-5">
              {/* Grand Total Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-center">
                  <span className="block text-xl font-bold text-emerald-400">{importResult.grandTotal.created}</span>
                  <span className="text-xs text-emerald-300/70">Created</span>
                </div>
                <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-xl text-center">
                  <span className="block text-xl font-bold text-blue-400">{importResult.grandTotal.updated}</span>
                  <span className="text-xs text-blue-300/70">Updated</span>
                </div>
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-center">
                  <span className="block text-xl font-bold text-amber-400">{importResult.grandTotal.skipped}</span>
                  <span className="text-xs text-amber-300/70">Skipped (Duplicate)</span>
                </div>
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-center">
                  <span className="block text-xl font-bold text-red-400">{importResult.grandTotal.failed}</span>
                  <span className="text-xs text-red-300/70">Failed</span>
                </div>
              </div>

              {/* Per-File Breakdown */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-white/60 uppercase tracking-wider">Per-File Breakdown</h4>
                {importResult.files.map((file, idx) => (
                  <div key={idx} className="p-4 bg-white/[0.02] border border-white/10 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-white/90">{file.filename}</p>
                        <p className="text-xs text-white/40">Sheet: {file.sheetName || "N/A"} • Total: {file.total} rows</p>
                      </div>
                      <div className="text-xs text-right">
                        <span className="text-emerald-400 font-medium">+{file.created} created</span>
                        {file.failed > 0 && (
                          <span className="ml-2 text-red-400 font-medium">({file.failed} failed)</span>
                        )}
                      </div>
                    </div>

                    {file.errors && file.errors.length > 0 && (
                      <div className="pt-2 border-t border-white/5">
                        <button
                          type="button"
                          onClick={() => setExpandedFileIdx(expandedFileIdx === idx ? null : idx)}
                          className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1 font-medium"
                        >
                          {expandedFileIdx === idx ? "Hide Issues" : `View ${file.errors.length} Issue(s)`}
                        </button>

                        {expandedFileIdx === idx && (
                          <div className="mt-2 space-y-1.5 max-h-40 overflow-y-auto text-xs bg-black/40 p-2.5 rounded-lg border border-white/5">
                            {file.errors.map((err, errIdx) => (
                              <div key={errIdx} className="text-white/70">
                                <span className="text-white/40 font-mono">Row {err.row}:</span>{" "}
                                {err.sku && <span className="text-white/60 font-mono">[{err.sku}] </span>}
                                <span className="text-red-400/90">{err.reason}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Reset to import more */}
              <button
                type="button"
                onClick={() => {
                  setImportResult(null);
                  setSelectedFiles([]);
                }}
                className="w-full py-2.5 px-4 bg-white/10 hover:bg-white/15 border border-white/15 rounded-xl text-sm font-medium transition-colors"
              >
                Import More Files
              </button>
            </div>
          ) : (
            /* Upload & Configuration Form */
            <form id="bulk-import-form" onSubmit={handleSubmit} className="space-y-5">
              {/* File Dropzone */}
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1.5">
                  Excel Files (.xlsx, .xls) <span className="text-red-400">*</span>
                </label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-white/15 hover:border-white/30 rounded-xl p-5 text-center cursor-pointer transition-colors bg-white/[0.01] hover:bg-white/[0.03]"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <svg className="w-8 h-8 mx-auto text-white/30 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <p className="text-sm font-medium text-white/80">Click or drag & drop files here</p>
                  <p className="text-xs text-white/40 mt-1">Select up to 10 files (max 10MB each)</p>
                </div>

                {/* Selected Files List */}
                {selectedFiles.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {selectedFiles.map((file, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-xs"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-emerald-400">📄</span>
                          <span className="text-white/90 font-medium truncate">{file.name}</span>
                          <span className="text-white/40">({(file.size / 1024).toFixed(0)} KB)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(idx)}
                          className="text-white/40 hover:text-white ml-2 transition-colors"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Form Defaults Section */}
              <div className="pt-3 border-t border-white/10 space-y-4">
                <h4 className="text-xs font-semibold text-white/60 uppercase tracking-wider">
                  Fallback Defaults (Used when columns are blank or absent)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Category */}
                  <div>
                    <label className="block text-xs font-medium text-white/70 mb-1">
                      Default Category
                    </label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-white/20"
                    >
                      <option value="">(Auto-detect from Category column in sheet)</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id} className="bg-[#1a1a1a]">
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Selling Price */}
                  <div>
                    <label className="block text-xs font-medium text-white/70 mb-1">
                      Default Selling Price (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 499 (if not in sheet)"
                      value={defaultPrice}
                      onChange={(e) => setDefaultPrice(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/25 focus:outline-none focus:ring-1 focus:ring-white/20"
                    />
                  </div>

                  {/* Compare At Price */}
                  <div>
                    <label className="block text-xs font-medium text-white/70 mb-1">
                      Default Compare Price (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 799"
                      value={defaultComparePrice}
                      onChange={(e) => setDefaultComparePrice(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/25 focus:outline-none focus:ring-1 focus:ring-white/20"
                    />
                  </div>

                  {/* Brand */}
                  <div>
                    <label className="block text-xs font-medium text-white/70 mb-1">
                      Default Brand
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Uma Enterprises"
                      value={defaultBrand}
                      onChange={(e) => setDefaultBrand(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/25 focus:outline-none focus:ring-1 focus:ring-white/20"
                    />
                  </div>
                </div>

                {/* Duplicate Policy */}
                <div className="pt-2">
                  <label className="block text-xs font-medium text-white/70 mb-2">
                    Duplicate SKU Handling
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${duplicateStrategy === 'skip' ? 'bg-white/10 border-white/30' : 'bg-white/[0.02] border-white/10'}`}>
                      <input
                        type="radio"
                        name="duplicateStrategy"
                        value="skip"
                        checked={duplicateStrategy === 'skip'}
                        onChange={() => setDuplicateStrategy('skip')}
                        className="mt-0.5"
                      />
                      <div>
                        <span className="block text-xs font-medium text-white">Skip duplicates</span>
                        <span className="text-[11px] text-white/40">Keep existing product untouched if SKU already exists.</span>
                      </div>
                    </label>

                    <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${duplicateStrategy === 'update' ? 'bg-white/10 border-white/30' : 'bg-white/[0.02] border-white/10'}`}>
                      <input
                        type="radio"
                        name="duplicateStrategy"
                        value="update"
                        checked={duplicateStrategy === 'update'}
                        onChange={() => setDuplicateStrategy('update')}
                        className="mt-0.5"
                      />
                      <div>
                        <span className="block text-xs font-medium text-white">Update existing</span>
                        <span className="text-[11px] text-white/40">Update details & images for matching SKUs.</span>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Active / Featured Toggles */}
                <div className="flex items-center gap-6 pt-1 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="rounded border-white/20 text-white focus:ring-0"
                    />
                    <span className="text-white/80">Publish immediately (Active)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isFeatured}
                      onChange={(e) => setIsFeatured(e.target.checked)}
                      className="rounded border-white/20 text-white focus:ring-0"
                    />
                    <span className="text-white/80">Mark as Featured</span>
                  </label>
                </div>
              </div>

              {/* Error Alert */}
              {errorMessage && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-400">
                  {errorMessage}
                </div>
              )}
            </form>
          )}
        </div>

        {/* Modal Footer */}
        <div className="pt-4 border-t border-white/10 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-sm font-medium transition-colors"
          >
            {importResult ? "Close" : "Cancel"}
          </button>

          {!importResult && (
            <button
              type="submit"
              form="bulk-import-form"
              disabled={isSubmitting || selectedFiles.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2 bg-white text-[#0f0f0f] rounded-lg text-sm font-medium hover:bg-white/90 disabled:opacity-50 transition-colors"
            >
              {isSubmitting ? (
                <>
                  <svg className="animate-spin w-4 h-4 text-[#0f0f0f]" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Processing & Uploading Images...
                </>
              ) : (
                `Import ${selectedFiles.length > 0 ? `(${selectedFiles.length} file${selectedFiles.length > 1 ? "s" : ""})` : ""}`
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

