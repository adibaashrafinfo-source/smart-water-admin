import { useState,type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import appCss from '@/styles.css?url';
export function PreviewFrame({children}:{children:ReactNode}){const [body,setBody]=useState<HTMLElement|null>(null);return <iframe className="cms-preview-frame" title="Live page preview" srcDoc={`<!doctype html><html><head><link rel="stylesheet" href="${appCss}"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Oswald:wght@500;600&display=swap"></head><body></body></html>`} onLoad={e=>setBody(e.currentTarget.contentDocument?.body ?? null)}>{body && createPortal(<div className="public-site">{children}</div>,body)}</iframe>;}
