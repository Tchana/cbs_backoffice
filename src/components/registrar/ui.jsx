import { createPortal } from "react-dom";
import { X } from "lucide-react";

export const inputClass =
  "w-full rounded-lg border border-gray-600 bg-gray-800 px-3 py-2 text-sm text-gray-100 disabled:opacity-50";
export const primaryButton =
  "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButton =
  "rounded-lg border border-gray-600 bg-gray-800 px-3 py-1.5 text-sm text-gray-200 hover:bg-gray-700 disabled:opacity-50";
export const cardClass = "rounded-xl border border-gray-700 bg-gray-800/60 p-4";
export const tableWrap = "overflow-x-auto rounded-lg border border-gray-700";
export const headClass = "bg-gray-900/60 text-left text-xs uppercase tracking-wide text-gray-500";

export const Field = ({ label, children }) => (
  <label className="block">
    <span className="mb-1 block text-xs text-gray-400">{label}</span>
    {children}
  </label>
);

export const ErrorText = ({ children }) =>
  children ? (
    <p role="alert" className="rounded-lg border border-red-700/40 bg-red-900/20 px-4 py-2 text-sm text-red-300">
      {children}
    </p>
  ) : null;

export const Modal = ({ title, onClose, wide, children }) =>
  createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-label={title}
        className={`relative flex max-h-full w-full flex-col rounded-xl border border-gray-700 bg-gray-800 text-gray-100 shadow-2xl ${
          wide ? "max-w-3xl" : "max-w-md"
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-gray-700 px-5 py-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-strong">
            <X size={20} />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
