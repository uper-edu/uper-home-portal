import {Check,type LucideIcon} from 'lucide-react';
import {AdminStatus} from '../AdminStatus';
import {AdminSearchField} from './AdminSearchField';
import {adminFieldName,useAdminField} from '../AdminForm';
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { crmId } from "../../utils/crmIndonesian";
import type { CrmLanguage } from "../../utils/crmLanguage";
export interface AdminSelectChoice {
  value: string;
  label: string;
  description?: string;
  optionStatus?: {tone:'warning'|'danger';label:string};
  count?: number;
  disabled?: boolean;
  activateWhenSelected?: boolean;
  group?: string;
}

function ChoiceTitle({option}:{option:AdminSelectChoice}){
  return <span className="crm-choice-title">
    {option.optionStatus&&<><AdminStatus tone={option.optionStatus.tone} emphasis>{option.optionStatus.label}</AdminStatus>{' '}</>}
    {option.label}
  </span>;
}

/** Reuses the CRM filter trigger, popover, option and focus styles for editing. */
export function AdminSingleSelect({
  label,
  value,
  options,
  onChange,
  lang,
  isLight,
  searchable = false,
  searchByValue = false,
  filterBaseline,
  activeFilter = filterBaseline !== undefined && value !== filterBaseline,
  disabled = false,
  className = "",
  multiple = false,
  values = [],
  onValuesChange,
  emptyLabel,
  displayValue,
  triggerIcon:TriggerIcon,
  beside,
  footer,
  required: ownRequired,
  controlId,
  invalid,
  describedBy,
}: {
  required?: boolean;
  controlId?: string;
  invalid?: boolean;
  describedBy?: string;
  label: string;
  value: string;
  options: AdminSelectChoice[];
  onChange: (value: string) => void;
  lang: CrmLanguage;
  isLight: boolean;
  searchable?: boolean;
  searchByValue?: boolean;
  /** Unrestricted value, or the baseline for a preset without an "all" option. Omit on form fields. */
  filterBaseline?: string;
  /** Explicit state for multi-selects and filters with a separate apply step. */
  activeFilter?: boolean;
  disabled?: boolean;
  className?: string;
  multiple?: boolean;
  values?: string[];
  onValuesChange?: (values: string[]) => void;
  emptyLabel?: string;
  displayValue?: string;
  triggerIcon?: LucideIcon;
  /** Leave a narrow record list unobscured when there is room beside it. */
  beside?: React.RefObject<HTMLElement|null>;
  footer?: (close: () => void) => React.ReactNode;
}) {
  const id = useId(),field=useAdminField(),required=ownRequired??field?.required??false;
  label=adminFieldName(label);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState({ top: 0, left: 0, width: 240 });
  const t = (en: string, zh: string) =>
    lang === "id" ? crmId(en) : lang === "zh" ? zh : en;
  const numberFormat = options.some(option => option.count !== undefined) ? new Intl.NumberFormat(lang) : undefined;
  const selectedValues = multiple ? values : [value];
  const filterCount = multiple && activeFilter ? values.length : 0;
  const countLabel = filterCount
    ? lang === 'zh' ? '已选' + filterCount + '项' : lang === 'id' ? filterCount + ' dipilih' : filterCount + ' selected'
    : undefined;
  const selected = options.find((option) => option.value === value);
  const visible = options.filter(
    (option) =>
      !searchable ||
      (option.label + (searchByValue ? " " + option.value : ""))
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  const focusPopupItem = (item?: HTMLElement | null) => {
    if (!item) return;
    item.focus({ preventScroll: true });
    const list = item.closest<HTMLElement>('.crm-filter-options');
    if (!list) return;
    const bounds = list.getBoundingClientRect();
    const choice = item.getBoundingClientRect();
    if (choice.top < bounds.top) list.scrollTop += choice.top - bounds.top;
    else if (choice.bottom > bounds.bottom) list.scrollTop += choice.bottom - bounds.bottom;
  };
  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const bounds = trigger.current?.getBoundingClientRect();
      if (!bounds) return;
      const height = popup.current?.offsetHeight || 280;
      const width = Math.min(
        Math.max(bounds.width, 240),
        window.innerWidth - 24,
      );
      const edge=beside?.current?.getBoundingClientRect();
      if (edge && edge.right + width + 20 <= window.innerWidth) {
        setPosition({width,left:edge.right+8,top:Math.max(8,Math.min(edge.bottom+6,window.innerHeight-height-8))});
        return;
      }
      setPosition({
        width,
        left: Math.max(
          12,
          Math.min(bounds.left, window.innerWidth - width - 12),
        ),
        top: Math.max(
          8,
          bounds.bottom + height + 5 <= window.innerHeight
            ? bounds.bottom + 5
            : bounds.top - height - 5,
        ),
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, query, visible.length, beside]);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (
        !trigger.current?.contains(event.target as Node) &&
        !popup.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    focusPopupItem(
      popup.current?.querySelector<HTMLElement>('input[type="search"]') ||
      popup.current?.querySelector<HTMLElement>(
        '[aria-selected="true"]:not(:disabled)',
      ) ||
      popup.current?.querySelector<HTMLElement>(
        '[role="option"]:not(:disabled)',
      )
    );
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  const keyboard = (event: React.KeyboardEvent) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "Tab") {
      const field = popup.current?.querySelector<HTMLInputElement>('input[type="search"]');
      const firstChoice = popup.current?.querySelector<HTMLElement>('[aria-selected="true"]:not(:disabled)')
        || popup.current?.querySelector<HTMLElement>('[role="option"]:not(:disabled)');
      const footerButtons = Array.from(popup.current?.querySelectorAll<HTMLButtonElement>(
        '.crm-filter-popover-footer button:not(:disabled)',
      ) ?? []);
      const index = footerButtons.indexOf(event.target as HTMLButtonElement);
      const next = index >= 0
        ? event.shiftKey ? footerButtons[index - 1] ?? firstChoice ?? field : footerButtons[index + 1]
        : event.shiftKey ? (event.target === field ? undefined : field)
          : (event.target === field ? firstChoice ?? footerButtons[0] : footerButtons[0]);
      if (next) {
        event.preventDefault();
        focusPopupItem(next);
      } else close();
      return;
    }
    if (
      !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) ||
      (event.target instanceof HTMLInputElement &&
        ["Home", "End"].includes(event.key))
    )
      return;
    const items = Array.from(
      popup.current?.querySelectorAll<HTMLButtonElement>(
        '[role="option"]:not(:disabled)',
      ) || [],
    );
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? (current + 1) % items.length
            : (current <= 0 ? items.length : current) - 1;
    event.preventDefault();
    focusPopupItem(items[next]);
  };
  return (
    <div
      className={"crm-filter-area crm-detail-choice " + className}
      data-theme={isLight ? "light" : "dark"}
    >
      <button
        ref={trigger}
        type="button"
        className={'crm-filter-dimension-button'+(activeFilter?' is-selected':'')}
        id={controlId||field?.id}
        role={!multiple||required?'combobox':undefined}
        aria-required={required||undefined}
        aria-invalid={invalid||undefined}
        aria-describedby={describedBy}
        data-admin-has-value={multiple?values.length>0:!!value}
        title={TriggerIcon?label+' · '+selected?.label:undefined}
        aria-label={label}
        aria-description={[displayValue||(selected?[selected.optionStatus?.label,selected.label,selected.description].filter(Boolean).join('; '):!multiple?emptyLabel:undefined),
          countLabel,activeFilter?(lang==='id'?'Filter aktif':t('Filter applied','筛选已启用')):undefined].filter(Boolean).join('; ')||undefined}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
          setQuery("");
        }}
        onKeyDown={(event) => {
          if (!open && ["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            setQuery("");
            setOpen(true);
          } else keyboard(event);
        }}
      >
        {TriggerIcon?<TriggerIcon size={18} aria-hidden="true"/>:<>
        {activeFilter&&<Check size={14} className="crm-choice-active-mark" aria-hidden="true"/>}
        <span className={'crm-filter-dimension-value'+(selected?.description&&!displayValue?' crm-choice-detail':'')}>
          {selected?.description&&!displayValue&&!multiple?<><span className="crm-choice-title">{selected.label}</span><span className="crm-choice-description">{selected.description}</span></>:displayValue ??
            (multiple
              ? values.length
                ? values
                    .map((v) => options.find((o) => o.value === v)?.label || v)
                    .join(lang === "zh" ? "、" : ", ")
                : emptyLabel || t("All", "全部")
              : selected?.label ||
                value ||
                emptyLabel ||
                (value ? t("Unavailable option", "选项已失效") : t("Please select", "请选择")))}
        </span>
        {filterCount > 0 && <b className="crm-choice-filter-count" aria-hidden="true">{filterCount}</b>}
        <span aria-hidden="true">⌄</span>
        </>}
      </button>
      {open &&
        createPortal(
          <div
            ref={popup}
            className="crm-filter-area crm-detail-choice-popup"
            data-theme={isLight ? "light" : "dark"}
            style={{ position: "fixed", ...position, zIndex: 100 }}
            onKeyDown={keyboard}
            onBlur={(event) => {
              if (
                event.relatedTarget &&
                !event.currentTarget.contains(event.relatedTarget as Node) &&
                event.relatedTarget !== trigger.current
              )
                setOpen(false);
            }}
          >
            <div
              id={id}
              role="dialog"
              aria-label={label + t(" options", "选项")}
              className="crm-filter-popover"
            >
              {searchable && (
                <AdminSearchField className="crm-filter-option-search"
                  label={t("Search ", "搜索") + label}
                  placeholder={t("Find options…", "搜索选项…")}
                  value={query}
                  onChange={setQuery}
                />
              )}
              <div
                role="listbox"
                aria-label={label}
                aria-multiselectable={multiple || undefined}
                className="crm-filter-options"
              >
                {visible.map((option,index) => (
                 <Fragment key={option.value}>
                  {option.group&&option.group!==visible[index-1]?.group&&<div className="crm-choice-group" role="presentation">{option.group}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={selectedValues.includes(option.value)}
                    disabled={option.disabled}
                    key={option.value}
                    className="crm-filter-option crm-filter-single-option"
                    onClick={() => {
                      if (multiple)
                        onValuesChange?.(
                          values.includes(option.value)
                            ? values.filter((v) => v !== option.value)
                            : [...values, option.value],
                        );
                      else {
                        if (option.value !== value || option.activateWhenSelected) onChange(option.value);
                        close();
                      }
                    }}
                  >
                    {multiple ? (
                      <input
                        type="checkbox"
                        checked={values.includes(option.value)}
                        disabled={option.disabled}
                        readOnly
                        tabIndex={-1}
                        aria-hidden="true"
                        style={{ pointerEvents: "none" }}
                      />
                    ) : (
                      <span
                        className="crm-filter-selection-mark"
                        aria-hidden="true"
                      >
                        {option.value === value ? "✓" : ""}
                      </span>
                    )}
                    <span className={option.description?'crm-choice-detail':undefined}>{option.description?<><ChoiceTitle option={option}/><span className="crm-choice-description">{option.description}</span></>:option.optionStatus?<ChoiceTitle option={option}/>:option.label}</span>
                    {option.count !== undefined && <span className="crm-choice-count">{numberFormat?.format(option.count)}</span>}
                  </button>
                 </Fragment>
                ))}
              </div>
              {multiple && (
                <div className="crm-filter-popover-footer">
                  {footer ? (
                    footer(close)
                  ) : (
                    <button type="button" onClick={() => onValuesChange?.([])}>
                      {t("Clear filter (all)", "清除筛选（全部）")}
                    </button>
                  )}
                </div>
              )}
              {!visible.length && (
                <p className="crm-filter-no-options" role="status">
                  {t("No matching options", "无匹配选项")}
                </p>
              )}
            </div>
          </div>,
          // Keep nested options in the same top layer as their parent popover.
          trigger.current?.closest("dialog, [data-admin-select-host]") || document.body,
        )}
    </div>
  );
}
