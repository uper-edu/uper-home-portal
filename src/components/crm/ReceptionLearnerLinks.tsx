import { useEffect, useId, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, X } from 'lucide-react';
import type { CrmLanguage } from '../../utils/crmLanguage';
import { learnerSalesUrl } from '../../utils/promotionNavigation';
import { learnerAction, paymentPath } from '../../utils/learnerAction';
import type {WhatsAppLanguage} from '../../utils/whatsappInteractive';
import './reception-learner-links.css';

type Labels = readonly [string, string, string];
const groups: readonly { title: Labels; links: readonly (readonly [string, ...Labels])[] }[] = [
  { title: ['报名与选课', 'Enrolment and classes', 'Pendaftaran dan kelas'], links: [
    ['/enrollment', '选班报名', 'Choose a class', 'Pilih kelas'],
    ['/enrollment/mine', '查看我的报名', 'My registrations', 'Pendaftaran saya'],
    ['/enrollment/interest', '登记课程需求', 'Register course interest', 'Daftarkan minat kursus'],
  ] },
  { title: ['课程与咨询', 'Courses and enquiries', 'Kursus dan konsultasi'], links: [
    ['/hsk', 'HSK 课程目录', 'HSK courses', 'Kursus HSK'],
    ['/chat', '官网咨询', 'Website chat', 'Chat situs'],
    ['/faq', '常见问题', 'Frequently asked questions', 'Pertanyaan umum'],
  ] },
];

function positionPanel(trigger: HTMLButtonElement | null, panel: HTMLDivElement | null) {
  if (!trigger || !panel) return;
  const anchor = trigger.getBoundingClientRect();
  const { width, height } = panel.getBoundingClientRect();
  const margin = 8;
  const below = anchor.bottom + 6;
  const above = anchor.top - height - 6;
  panel.style.setProperty('--learner-links-left', Math.max(margin, Math.min(anchor.right - width, window.innerWidth - width - margin)) + 'px');
  panel.style.setProperty('--learner-links-top', (below + height <= window.innerHeight - margin ? below : Math.max(margin, above)) + 'px');
}

export type LearnerPreview={path:string;name:string;label:string;text:string};
export function ReceptionLearnerLinks({ lang, isLight, channel, conversationId, onPreview, blockedReason }: {
  onPreview?:(preview:LearnerPreview)=>void;blockedReason?:string;
  lang: CrmLanguage; isLight: boolean; channel: 'web' | 'whatsapp'; conversationId: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const attempt = useRef(0);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ path: string; copied: boolean }>();
  const [preview, setPreview] = useState(false);
  const [prepared, setPrepared] = useState<{urls:Map<string,string>;sections:typeof groups;language:WhatsAppLanguage}>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setFailed(false);
    const endpoint = `/api/crm/reception/${channel}/${encodeURIComponent(conversationId)}/learner-links`;
    void fetch(endpoint, {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}',
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])}).then(async response => {
      if (!response.ok) throw Error('Learner links unavailable');
      const link = await response.json();
      const destinations = new Map<string,string>();
      const paymentLinks: [string,...Labels][] = link.payments.map((order:{id:string;level?:string;balance:boolean})=>{
        const label=[order.level,order.id].filter(Boolean).join(' · ');
        return [paymentPath(order),label,label,label];
      });
      const sections:typeof groups=paymentLinks.length?[{title:['继续缴费','Continue payment','Lanjutkan pembayaran'],links:paymentLinks},...groups]:groups;
      for (const group of sections) for (const [path] of group.links) {
        destinations.set(path, learnerSalesUrl(window.location.origin, path, link));
      }
      if (!controller.signal.aborted) setPrepared({urls:destinations,sections,language:link.language});
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open, channel, conversationId, retry]);
  const t = (...labels: Labels) => labels[lang === 'zh' ? 0 : lang === 'id' ? 2 : 1];

  useEffect(() => {
    if (!open || !panel.current) return;
    const reposition = () => positionPanel(trigger.current, panel.current);
    const observer = new ResizeObserver(reposition);
    observer.observe(panel.current);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open]);

  async function copy(path: string, url: string) {
    const current = ++attempt.current;
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      // Browser restrictions can block clipboard access. Keep the URL available for manual copying.
    }
    if (current !== attempt.current) return;
    setResult({ path, copied });
    setPreview(!copied);
  }

  const close = t('关闭快捷链接', 'Close quick links', 'Tutup tautan cepat');
  return <>
    <button type="button" ref={trigger} className="reception-learner-trigger" popoverTarget={id}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={id}>
      <Link2 size={15} aria-hidden="true" />{t('快捷链接', 'Quick links', 'Tautan cepat')}
    </button>
    <div id={id} ref={panel} popover="auto" role="dialog" aria-labelledby={id + '-title'}
      className="reception-learner-panel" data-theme={isLight ? 'light' : 'dark'}
      onToggle={event => {
        const visible = event.currentTarget.matches(':popover-open');
        if (visible) positionPanel(trigger.current, panel.current);
        else {
          attempt.current++;
          setPrepared(undefined);
          setResult(undefined);
          setPreview(false);
        }
        setOpen(visible);
      }}>
      <div className="reception-learner-panel-head">
        <h3 id={id + '-title'}>{t('学员常用链接', 'Learner links', 'Tautan siswa')}</h3>
        <button className="admin-compact-action" type="button" aria-label={close} title={close}
          popoverTarget={id} popoverTargetAction="hide">
          <X size={17} aria-hidden="true" />
        </button>
      </div>
      {open && !prepared && <div role="status">{failed ? <>
        {t('无法生成链接。','Unable to create links.','Gagal membuat tautan.')}
        <button type="button" className="admin-compact-action" onClick={()=>setRetry(value=>value+1)}>{t('重试','Retry','Coba lagi')}</button>
      </> : t('正在生成链接…','Creating links…','Membuat tautan…')}</div>}
      {open && prepared && blockedReason && <p role="status">{blockedReason}</p>}
      {open && prepared && prepared.sections.map(({ title, links }) => <section key={title[0]} aria-label={t(...title)}>
        <h4>{t(...title)}</h4>
        <ul>
          {links.map(([path, ...names]) => {
            const name = t(...names);
            const action=onPreview&&prepared.language&&learnerAction(path,prepared.language);
            const url = prepared.urls.get(path)!;
            const copied = result?.path === path && result.copied;
            const CopyIcon = copied ? Check : Copy;
            const copyLabel = t('复制', 'Copy', 'Salin');
            const openLabel = t('打开', 'Open', 'Buka') + ' · ' + name;
            return <li className="reception-learner-row" key={path}>
              <span className="reception-learner-name">{name}</span>
                {action&&onPreview&&<button className="learner-send" type="button"
                  aria-label={t('发送给客户','Send to customer','Kirim ke pelanggan')+' · '+name}
                  onClick={()=>{panel.current?.hidePopover();onPreview({path,name,...action});}}>
                  {t('发送给客户','Send','Kirim')}</button>}
              <button type="button" className="admin-compact-action reception-learner-copy"
                aria-label={copyLabel + ' · ' + name} title={copyLabel + ' · ' + name} onClick={() => void copy(path, url)}>
                <CopyIcon size={15} aria-hidden="true" />{copyLabel}
              </button>
              <a href={url} target="_blank" rel="noopener noreferrer" className="admin-compact-action reception-learner-open"
                aria-label={openLabel} title={openLabel}><ExternalLink size={15} aria-hidden="true" /></a>
              <div className="reception-learner-result">
                <span role="status">{result?.path === path && (copied
                  ? t('已复制', 'Copied', 'Disalin')
                  : t('请手动复制', 'Copy manually', 'Salin manual'))}</span>
                {result?.path === path && <button type="button" aria-expanded={preview} aria-controls={id + '-url'}
                  onClick={() => setPreview(!preview)}>
                  {preview ? t('收起', 'Hide', 'Tutup') : t('查看链接', 'View link', 'Lihat tautan')}
                </button>}
              </div>
              {result?.path === path && <input id={id + '-url'} className="reception-learner-preview" hidden={!preview}
                aria-label={t('学员链接地址', 'Learner link address', 'Alamat tautan siswa') + ' · ' + name}
                readOnly value={url} onFocus={event => event.currentTarget.select()} />}
            </li>;
          })}
        </ul>
      </section>)}
    </div>
  </>;
}
