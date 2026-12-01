import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export function PublicSingleSelect({ label, value, options, onChange, disabled = false, placement = 'below', bottomBoundary }: {
  disabled?: boolean;
  placement?: 'below' | 'auto';
  bottomBoundary?: RefObject<HTMLElement | null>;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  useEffect(() => {
    if (disabled && details.current) details.current.open = false;
  }, [disabled]);
  useLayoutEffect(() => {
    if (!open || placement !== 'auto') return;
    const place = () => {
      const bounds = trigger.current?.getBoundingClientRect();
      const bottom = Math.min(window.innerHeight, bottomBoundary?.current?.getBoundingClientRect().top ?? window.innerHeight);
      if (bounds) setAbove(bounds.bottom + (popup.current?.offsetHeight || 0) + 8 > bottom && bounds.top > bottom - bounds.bottom);
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, placement, options.length, bottomBoundary]);
  function close(restoreFocus = false) {
    if (details.current) details.current.open = false;
    if (restoreFocus) trigger.current?.focus();
  }
  return <div className="public-select" data-disabled={disabled || undefined}>
    <span id={id}>{label}</span>
    <details ref={details} data-side={above ? 'above' : undefined}
      onToggle={event => setOpen(event.currentTarget.open)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
      onKeyDown={event => { if (event.key === 'Escape' && details.current?.open) { event.preventDefault(); close(true); } }}>
      <summary ref={trigger} aria-describedby={id} aria-disabled={disabled || undefined} tabIndex={disabled ? -1 : undefined}
        onClick={event => { if (disabled) event.preventDefault(); }}>{options.find(option => option.value === value)?.label ?? options[0]?.label}</summary>
      <div ref={popup} role="group" aria-labelledby={id}>
        {options.map(option => <button key={option.value} type="button" disabled={disabled} aria-pressed={option.value === value}
          onClick={() => { onChange(option.value); close(true); }}>{option.label}
          {option.value === value && <span aria-hidden="true">✓</span>}
        </button>)}
      </div>
    </details>
  </div>;
}
