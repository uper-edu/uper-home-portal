import {ArrowUpRight,ChevronDown,List} from 'lucide-react';
import {readWhatsAppInteractive} from '../../utils/whatsappInteractive';

/** A read-only view of the native control delivered to the customer's WhatsApp. */
export function WhatsAppInteractiveMessage({value}:{value:unknown}){
  const message=readWhatsAppInteractive(value);if(!message)return null;
  if(message.type==='cta_url')return <a className="wa-native-cta" href={message.action.parameters.url} target="_blank" rel="noopener noreferrer">{message.action.parameters.display_text}<ArrowUpRight size={16}/></a>;
  return <details className="wa-native-list"><summary><List size={16}/><span>{message.action.button}</span><ChevronDown size={14}/></summary>
    <ul>{message.action.sections[0].rows.map(row=><li key={row.id}><strong>{row.title}</strong><small>{row.description}</small></li>)}</ul>
  </details>;
}
