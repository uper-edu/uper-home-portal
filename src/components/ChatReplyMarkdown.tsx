import {publicWhatsAppContentEntryUrl,publicWhatsAppSource} from '../utils/publicWhatsAppEntry';
import {Children, isValidElement, type ReactNode} from 'react';
import Markdown, {type Components} from 'react-markdown';
import remarkGfm from 'remark-gfm';

const replyMarkdown:Components={
  p({node,children,...props}){
    const content=node?.children.filter(child=>child.type!=='text'||child.value.trim());
    const allStrong=content?.length&&content.every(child=>child.type==='element'&&child.tagName==='strong');
    return <p {...props}>{allStrong?Children.map(children,child=>(
      isValidElement<{children?:ReactNode}>(child)&&child.type==='strong'?child.props.children:child
    )):children}</p>;
  },
};

export default function ChatReplyMarkdown({content,language='en',source=''}:{content:string;language?:string;source?:string}) {
  const components:Components={...replyMarkdown,a({node,href,children,...props}){
    const target=publicWhatsAppContentEntryUrl(href??'',publicWhatsAppSource(typeof window==='undefined'?'':window.location.search,source),language);
    return <a {...props} href={target}>{children}</a>;
  }};
  return <Markdown components={components} remarkPlugins={[remarkGfm]}>{content}</Markdown>;
}
