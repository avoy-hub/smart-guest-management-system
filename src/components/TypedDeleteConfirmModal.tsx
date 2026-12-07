import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

interface TypedDeleteConfirmModalProps {
  isOpen: boolean;
  title: string;
  description: React.ReactNode;
  requiredPhrase: string;
  isDeleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

const TypedDeleteConfirmModalInner: React.FC<Omit<TypedDeleteConfirmModalProps, 'isOpen'>> = ({
  title,
  description,
  requiredPhrase,
  isDeleting = false,
  onCancel,
  onConfirm,
}) => {
  const [typedPhrase, setTypedPhrase] = useState('');
  const [mismatchError, setMismatchError] = useState('');
  const [pasteNotice, setPasteNotice] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    const timer = setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.value = '';
        inputRef.current.focus();
      }
    }, 50);
    return () => {
      clearTimeout(timer);
    };
  }, [requiredPhrase]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDeleting]);

  const isMatched = typedPhrase.trim() === requiredPhrase;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDeleting) return;
    if (!isMatched) {
      setMismatchError('Please type the exact confirmation phrase shown above before deleting.');
      return;
    }
    setMismatchError('');
    void onConfirm();
  };

  const blockClipboardAction = (e: React.ClipboardEvent | React.MouseEvent | React.DragEvent) => {
    e.preventDefault();
    setPasteNotice('Copy and paste are disabled. Please type the exact phrase manually.');
  };

  const handleBeforeInput = (e: React.FormEvent<HTMLInputElement>) => {
    const nativeEvent = e.nativeEvent as InputEvent | undefined;
    const inputType = nativeEvent?.inputType;
    if (
      inputType === 'insertFromPaste' ||
      inputType === 'insertFromDrop' ||
      inputType === 'insertFromYank'
    ) {
      e.preventDefault();
      setPasteNotice('Copy and paste are disabled. Please type the exact phrase manually.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={() => !isDeleting && onCancel()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="typed-delete-modal-title"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950/70 dark:text-rose-400">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="typed-delete-modal-title"
              className="font-display text-base font-bold text-slate-900 dark:text-white"
            >
              {title}
            </h2>
            <div className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {description}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate autoComplete="off" className="mt-4 space-y-3">
          <div
            className="select-none rounded-xl border border-rose-200 bg-rose-50/75 p-3.5 dark:border-rose-500/30 dark:bg-rose-950/35"
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <p className="text-[11px] font-semibold text-rose-900 dark:text-rose-200">
              Manually type the exact confirmation phrase below to enable deletion:
            </p>
            <p className="mt-1.5 select-none break-words rounded-lg border border-rose-200/80 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-rose-500/30 dark:bg-slate-950 dark:text-slate-100">
              {requiredPhrase}
            </p>
          </div>

          <div>
            <label
              htmlFor="typed-delete-confirmation-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Confirmation Phrase
            </label>
            <input
              ref={inputRef}
              id="typed-delete-confirmation-input"
              name="delete_confirmation_phrase"
              type="text"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              data-form-type="other"
              disabled={isDeleting}
              value={typedPhrase}
              onBeforeInput={handleBeforeInput}
              onChange={(e) => {
                setTypedPhrase(e.target.value);
                if (mismatchError) setMismatchError('');
                if (pasteNotice) setPasteNotice('');
              }}
              onPaste={blockClipboardAction}
              onCopy={blockClipboardAction}
              onCut={blockClipboardAction}
              onDrop={blockClipboardAction}
              onContextMenu={blockClipboardAction}
              placeholder="Type the exact phrase above..."
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 transition-colors focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800/50"
            />
            {isMatched ? (
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Phrase matched. Click Yes to permanently delete.</span>
              </p>
            ) : pasteNotice ? (
              <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                {pasteNotice}
              </p>
            ) : mismatchError || typedPhrase.trim().length > 0 ? (
              <p className="mt-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-400">
                {mismatchError || 'Phrase does not match the exact required text yet.'}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isDeleting}
              onClick={onCancel}
              className="min-h-[40px] cursor-pointer rounded-xl border border-slate-200 px-5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              No
            </button>
            <button
              type="submit"
              disabled={!isMatched || isDeleting}
              className="min-h-[40px] cursor-pointer rounded-xl bg-rose-600 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-rose-300 disabled:opacity-70 dark:disabled:bg-rose-900/50"
            >
              {isDeleting ? 'Deleting...' : 'Yes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const TypedDeleteConfirmModal: React.FC<TypedDeleteConfirmModalProps> = ({
  isOpen,
  ...props
}) => {
  if (!isOpen) return null;
  return <TypedDeleteConfirmModalInner key={props.requiredPhrase} {...props} />;
};
