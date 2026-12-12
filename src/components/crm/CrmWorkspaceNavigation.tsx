import {Link} from 'react-router-dom';
import {BarChart3, BookOpen, Headset, ListChecks, Megaphone, Settings, Target, Users} from 'lucide-react';
import {adminText} from '../AdminHeader';
import type {CrmEmployee} from '../CrmAccess';
import {canViewEnrollmentManagement} from '../../utils/crmEnrollmentManagement';
import {dashboardScopes} from '../../utils/crmOperationsDashboard';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {CrmQueueCount} from './CrmQueueCount';

export const canOpenSalesOperations = (employee: CrmEmployee) =>
  ['notifications.manage', 'crm.operations.manage', 'notifications.read'].some(permission => employee.permissions.includes(permission));

const items = [
  ['dashboard', BarChart3, 'Operations dashboard', 'Dasbor operasional', '经营看板'],
  ['campaigns', Megaphone, 'Marketing Campaigns', 'Kampanye pemasaran', '营销活动中心'],
  ['leads', Users, 'Customers', 'Pelanggan', '客户'],
  ['whatsapp', Headset, 'Conversations', 'Percakapan', '客户会话'],
  ['monitor', BarChart3, 'Consultation monitor', 'Pemantauan konsultasi', '咨询运营监控'],
  ['opportunities', Target, 'Opportunities', 'Peluang', '商机'],
  ['enrollment-management', ListChecks, 'Enrollment management', 'Pengelolaan pendaftaran', '报名管理'],
  ['policy', Settings, 'Sales Operations', 'Operasi penjualan', '销售运营'],
  ['docs', BookOpen, 'Documentation', 'Dokumentasi', '系统文档'],
] as const;

type Section = typeof items[number][0];
type Module = Exclude<Section, 'monitor'> | 'enrollment-aftercare';

export function CrmWorkspaceNavigation({employee, lang, active, onModule, onMonitor, identityCount, promotionCount}: {
  employee: CrmEmployee; lang: CrmLanguage; active: Module | 'monitor';
  onModule?: (module: Module) => void; onMonitor?: (href: string) => void;
  identityCount?: number; promotionCount?: number;
}) {
  const allowed: Partial<Record<Section, boolean>> = {
    dashboard: dashboardScopes(employee).view,
    'enrollment-management': canViewEnrollmentManagement(employee),
    policy: canOpenSalesOperations(employee),
  };
  return <>{items.filter(([section]) => allowed[section] !== false).map(([section, Icon, en, id, zh]) => {
    const current = active === section || active === 'enrollment-aftercare' && section === 'enrollment-management' ? 'page' : undefined;
    const content = <><Icon size={16} aria-hidden="true"/>{adminText(lang,en,id,zh)}
      {section === 'leads' && <CrmQueueCount queue="identity" count={identityCount} lang={lang}/>}
      {section === 'campaigns' && <CrmQueueCount queue="promotion" count={promotionCount} lang={lang}/>}</>;
    if (section !== 'monitor' && onModule) return <button key={section} type="button" aria-current={current} onClick={() => onModule(section)}>{content}</button>;
    const href = section === 'monitor' ? '/monitor?lang='+lang : '/crm?tab='+section+'&lang='+lang;
    return <Link key={section} to={href} aria-current={current} onClick={event => {
      if (section !== 'monitor' || !onMonitor || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onMonitor(href);
    }}>{content}</Link>;
  })}</>;
}
