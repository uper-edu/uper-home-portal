import CrmAccess,{CrmAccountControls} from '../components/CrmAccess';
import {CrmReception} from '../components/crm/CrmReception';
import {CrmUiProvider} from '../components/crm/CrmUiLanguage';
import {PageMetadata} from '../components/PageMetadata';
import {useAdminTheme} from '../utils/adminPreferences';
import {adminText} from '../components/AdminHeader';
import '../components/admin-workspace.css';

// Standalone entry. Skip unrelated CRM navigation, reports and directory bootstrap.
export default function Inbox(){
 const {isLight}=useAdminTheme();
 return <CrmAccess>{(employee,lang)=>employee.permissions.includes('crm.read')?
  <CrmUiProvider lang={lang}>
   <div data-inbox data-fluid data-admin-workspace="crm" data-theme={isLight?'light':'dark'} className="flex flex-col font-sans select-text">
    <PageMetadata lang={lang} options={{module:'whatsapp'}}/>
    <CrmReception key={employee.id} actorId={employee.id} lang={lang} isLight={isLight}/>
   </div>
  </CrmUiProvider>:
  <main className="p-8"><PageMetadata lang={lang} options={{state:"denied"}}/><CrmAccountControls lang={lang} isLight={true}/><h1>{lang === "zh" ? "无 CRM 访问权限" : lang === "id" ? "Tidak memiliki akses CRM" : "CRM access denied"}</h1>{employee.permissions.includes("cms.manage") && <a href="/cms">{adminText(lang,"Content management","Manajemen konten","内容管理")}</a>}</main>}
 </CrmAccess>;
}
