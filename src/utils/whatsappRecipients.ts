/** Formatting only. Invalid identifiers remain visible for the existing settings validation. */
export function parseWhatsAppTestRecipients(text:string){
 return [...new Set(text.replace(/\p{Cf}/gu,'').split(/[,，\r\n]+/u).map(value=>value.trim()).filter(Boolean))];
}
