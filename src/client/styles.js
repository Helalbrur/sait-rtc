// Change the colours from your own CSS, for example: .vc { --vc-accent: #7a3e9d }
export const CSS = `
:where(.vc){--vc-accent:#0b6b5d;--vc-danger:#c9302c;--vc-radius:12px}
.vc{font-family:inherit;line-height:1.45;--vc-line:color-mix(in srgb,currentColor 16%,transparent);--vc-soft:color-mix(in srgb,currentColor 7%,transparent)}
.vc *{box-sizing:border-box}
.vc [hidden]{display:none!important}
.vc p,.vc h2,.vc ul{margin:0;padding:0}
.vc svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}

.vc button{font:inherit;color:#fff;border:0;cursor:pointer;margin:0}
.vc button:focus-visible{outline:3px solid color-mix(in srgb,var(--vc-accent) 55%,#fff);outline-offset:2px}
.vc-button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:0 18px;border-radius:8px;background:var(--vc-accent);font-weight:600!important}
.vc-button:hover{background:color-mix(in srgb,var(--vc-accent) 86%,#000)}
.vc-button svg{width:18px;height:18px}
.vc .vc-plain{background:var(--vc-soft);color:inherit}
.vc .vc-plain:hover{background:var(--vc-line)}

.vc-avatar{display:grid;place-items:center;flex:none;width:42px;height:42px;border-radius:50%;background:var(--vc-accent);color:#fff;font-weight:600}

.vc .vc-notice{padding:12px 16px;margin-bottom:16px;border-radius:8px;background:var(--vc-soft)}
.vc .vc-error{background:color-mix(in srgb,var(--vc-danger) 13%,transparent)}

.vc .vc-title{display:flex;align-items:center;gap:10px;min-height:54px;padding-bottom:12px;border-bottom:1px solid var(--vc-line)}
.vc-count{font-size:.95rem;font-weight:400;opacity:.7}
.vc-users{list-style:none}
.vc-user{display:flex;align-items:center;gap:14px;padding:12px 0;border-bottom:1px solid var(--vc-line)}
.vc-name{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:500}
.vc .vc-empty{padding:28px 0;opacity:.75}

.vc-incoming{display:flex;flex-direction:column;align-items:center;text-align:center;padding:48px 20px;border:1px solid var(--vc-line);border-radius:var(--vc-radius)}
.vc-incoming .vc-avatar{width:88px;height:88px;font-size:2.2rem}
.vc .vc-caller{margin-top:18px;font-size:1.5rem;font-weight:600;overflow-wrap:anywhere}
.vc-hint{opacity:.75}
.vc-actions{display:flex;gap:12px;margin-top:28px}
.vc-actions .vc-button{min-width:130px;min-height:48px}

.vc-stage{position:relative;display:flex;flex-direction:column;overflow:hidden;width:100%;height:min(680px,72vh);border-radius:var(--vc-radius);background:#15191b;color:#fff}
.vc-stage-voice{height:min(480px,72vh)}
.vc-stage:fullscreen{height:100%;border-radius:0}
.vc-top{display:flex;flex-wrap:wrap;align-items:center;gap:2px 14px;min-height:54px;padding:10px 20px}
.vc-peer{overflow-wrap:anywhere}
.vc-status{font-variant-numeric:tabular-nums}
.vc-recording{padding:2px 10px;border-radius:4px;background:var(--vc-danger);font-size:.88rem}
.vc-grid{position:relative;flex:1;min-height:0;display:grid;gap:8px;padding:0 12px;grid-template-columns:repeat(var(--vc-columns,1),minmax(0,1fr));grid-auto-rows:minmax(0,1fr)}
.vc-tile{position:relative;overflow:hidden;min-height:0;border-radius:8px;background:#2a3033}
.vc-tile video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.vc-solo .vc-person video,.vc-screen video{object-fit:contain!important}
.vc-solo .vc-person{background:none}
.vc .vc-off{visibility:hidden}
.vc-local{transform:scaleX(-1)}
.vc-screen .vc-local{transform:none}
.vc-tile .vc-avatar{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:88px;height:88px;font-size:2.2rem}
.vc-label{position:absolute;left:8px;bottom:8px;max-width:calc(100% - 16px);padding:2px 9px;border-radius:4px;background:#000a;font-size:.85rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vc-solo .vc-self{position:absolute;right:24px;bottom:12px;width:22%;min-width:112px;aspect-ratio:4/3;box-shadow:0 0 0 1px #fff3}
.vc-stage-voice .vc-self{display:none}
.vc-spot{grid-template-rows:minmax(0,1fr);grid-auto-rows:110px;grid-template-columns:repeat(auto-fit,minmax(120px,1fr))}
.vc-spot .vc-person.vc-screen{order:-1;grid-column:1/-1}
.vc-spot .vc-tile:not(.vc-screen) .vc-avatar{width:52px;height:52px;font-size:1.3rem}
.vc .vc-warning,.vc .vc-toast{position:absolute;z-index:1;left:20px;max-width:min(420px,calc(100% - 40px));padding:8px 12px;border-radius:8px;background:#000c;font-size:.9rem}
.vc .vc-warning{top:60px}
.vc .vc-toast{bottom:90px}
.vc-controls{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;padding:14px 12px}
.vc-control{display:grid;place-items:center;width:48px;height:48px;padding:0;border-radius:50%;background:#3b4347}
.vc-control:hover{background:#50595e}
.vc .vc-is-off{background:#fff;color:#15191b}
.vc .vc-is-active{background:var(--vc-accent)}
.vc .vc-record.vc-is-active,.vc .vc-hangup{background:var(--vc-danger)}
.vc .vc-hangup:hover{background:color-mix(in srgb,var(--vc-danger) 86%,#000)}
.vc .vc-control:disabled{opacity:.55;cursor:not-allowed}
.vc-hangup svg{transform:rotate(135deg)}
.vc-panel{position:absolute;z-index:2;right:12px;bottom:84px;display:flex;flex-direction:column;gap:10px;width:min(360px,calc(100% - 24px));max-height:calc(100% - 150px);padding:14px 16px;border-radius:var(--vc-radius);background:#fff;color:#1b2326;box-shadow:0 8px 30px #0008}
.vc-panel-top{display:flex;align-items:center;justify-content:space-between}
.vc-add-list{overflow-y:auto;list-style:none}
.vc-link-row,.vc-join-form{display:flex;gap:8px}
.vc-link,.vc-code{flex:1;min-width:0;min-height:42px;padding:0 12px;border:1px solid color-mix(in srgb,currentColor 45%,transparent);border-radius:8px;background:transparent;color:inherit;font:inherit}

.vc-meeting{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding-bottom:24px;margin-bottom:24px;border-bottom:1px solid var(--vc-line)}
.vc-meeting-text{flex:1 1 220px}
.vc-code{width:150px;flex:1 1 130px}
.vc-select{flex:none;width:20px;height:20px;margin:0;accent-color:var(--vc-accent)}
.vc h2{font-size:1.15rem;font-weight:600}
.vc-group{margin-left:auto}

.vc-drop{position:absolute;inset:0;z-index:1;display:grid;place-items:center;padding:24px;text-align:center;font-weight:600;font-size:1.1rem;pointer-events:none;background:#fffffff0;color:#1b2326}
.vc-drop-ready{outline:3px dashed var(--vc-accent);outline-offset:-12px;border-radius:var(--vc-radius)}
.vc-chat-layout{position:relative;display:grid;grid-template-columns:minmax(200px,280px) 1fr;height:min(640px,76vh);border:1px solid var(--vc-line);border-radius:var(--vc-radius);overflow:hidden}
.vc-chat-people{overflow-y:auto;border-right:1px solid var(--vc-line)}
.vc-chat-people .vc-title,.vc-chat-people .vc-empty{padding:16px}
.vc .vc-chat-user{display:flex;align-items:center;gap:12px;width:100%;padding:10px 16px;background:none;color:inherit;text-align:left}
.vc .vc-chat-user:hover{background:var(--vc-soft)}
.vc .vc-chat-user[aria-current]{background:color-mix(in srgb,var(--vc-accent) 14%,transparent)}
.vc .vc-chat-user:focus-visible{outline-offset:-3px}
.vc small{display:block;font-size:.85rem;font-weight:400;opacity:.75}
.vc-unread{min-width:24px;padding:2px 7px;border-radius:12px;background:var(--vc-accent);color:#fff;font-size:.85rem;text-align:center}
.vc .vc-choose{place-self:center;padding:24px;opacity:.75}
.vc-conversation{display:flex;flex-direction:column;min-width:0;min-height:0}
.vc-chat-top{display:flex;align-items:center;gap:12px;min-height:58px;padding:8px 16px;border-bottom:1px solid var(--vc-line)}
.vc-chat-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vc-presence{flex:none;font-size:.9rem;opacity:.75}
.vc-logs{flex:1;min-height:0}
.vc-log{display:flex;flex-direction:column;gap:8px;height:100%;padding:16px;overflow-y:auto}
.vc-msg{flex:none;align-self:flex-start;max-width:min(78%,460px);padding:9px 13px;border-radius:12px;background:var(--vc-soft)}
.vc-mine{align-self:flex-end;background:var(--vc-accent);color:#fff}
.vc-msg p{white-space:pre-wrap;overflow-wrap:anywhere}
.vc-msg time{display:block;margin-top:3px;font-size:.78rem;opacity:.8;text-align:right}
.vc-msg a{display:block;color:inherit}
.vc-msg img{display:block;max-width:100%;max-height:280px;border-radius:6px}
.vc-msg progress{width:200px;max-width:100%;accent-color:currentColor}
.vc-file{text-decoration:none}
.vc-file-name{overflow-wrap:anywhere;font-weight:600}
.vc-file .vc-file-name{text-decoration:underline;text-underline-offset:3px}
.vc-composer{display:flex;align-items:center;gap:6px;padding:10px 12px;border-top:1px solid var(--vc-line)}
.vc-input{flex:1;min-width:0;height:44px;padding:10px 12px;border:1px solid color-mix(in srgb,currentColor 45%,transparent);border-radius:8px;background:transparent;color:inherit;font:inherit;line-height:22px;resize:none;field-sizing:content;max-height:132px}
@supports (field-sizing:content){.vc-input{height:auto;min-height:44px}}
.vc-input:focus-visible{outline:3px solid color-mix(in srgb,var(--vc-accent) 55%,#fff)}
.vc .vc-tool{display:grid;place-items:center;flex:none;width:42px;height:42px;padding:0;border-radius:8px;background:none;color:inherit}
.vc .vc-tool:hover{background:var(--vc-soft)}
.vc .vc-send,.vc .vc-send:hover{background:var(--vc-accent);color:#fff}
.vc .vc-tool:disabled,.vc-input:disabled{opacity:.5;cursor:not-allowed}
.vc .vc-back{display:none}

@media (max-width:640px){
.vc-chat-layout{grid-template-columns:1fr}
.vc-chat-people{border-right:0}
.vc-has-active .vc-chat-people,.vc-choose{display:none}
.vc .vc-back{display:grid}
.vc-control{width:42px;height:42px}
.vc-controls{gap:5px;padding:12px 6px}
.vc-solo .vc-self{top:0;bottom:auto}
}`;
