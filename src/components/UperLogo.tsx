import type {ImgHTMLAttributes} from 'react';
import {UPER_LOGO_SRC} from '../utils/brandAssets';

export function UperLogo({className='',...props}:Omit<ImgHTMLAttributes<HTMLImageElement>,'src'>) {
  return <img alt="" {...props} src={UPER_LOGO_SRC} className={`uper-logo ${className}`}/>;
}
