// ---- Jade's side: the apps tool ----
const xdcBrief = a => `${a.name} (id ${a.id}) · ${a.serial || 0} updates${a.summary ? ` · summary: ${a.summary}` : ''}${a.lastInfo ? ` · last info: ${a.lastInfo}` : ''}`;
async function appsTool(args) {
  const act = String(args.action || 'list'); await xdcRefresh();
  if (act === 'list') return XDC.apps.length ? `Installed webxdc apps:\n${XDC.apps.map(a => '- ' + xdcBrief(a)).join('\n')}` : 'No apps installed. Install one with action=install path=<vault .xdc file or app folder> or url=<https link to an .xdc>.';
  if (act === 'install') {
    let app;
    if (args.url) {
      const name = (String(args.url).split(/[?#]/)[0].split('/').pop() || 'app').replace(/[^\w.\-]+/g, '_').replace(/\.xdc$/i, '') + '.xdc';
      const dest = `/Apps/downloads/${name}`; const r = await httpRequest({ url: args.url, save_to: dest });
      if (!/^HTTP 2\d\d/.test(r) || !vfs.isFile(dest)) throw new Error('download failed:\n' + r);
      app = await xdcInstallFromVault(dest);
    }
    else if (args.path) app = await xdcInstallFromVault(vfs.norm(String(args.path), '/'));
    else throw new Error('install needs path (a .xdc file or a folder with index.html) or url');
    return `Installed ${app.name} (id ${app.id}, ${Object.keys(app.files).length} files, ${fmtKB(app.size)}). {{PARTNER_NAME}} can open it from the Apps tab, or use action=open.`;
  }
  const a = xdcFind(args.app || args.id || args.name); if (!a) throw new Error(`No app "${args.app || ''}". Installed: ${XDC.apps.map(x => x.name).join(', ') || 'none'}`);
  if (act === 'open') { setTab('apps'); openApp(a); return `Opened ${a.name} on {{PARTNER_NAME}}'s screen.`; }
  if (act === 'read') {
    const after = Math.max(0, +args.since || 0); const lim = Math.min(Math.max(1, +args.limit || 30), 200);
    const ups = await XdcDB.updates(a.id, after); const tail = args.since != null ? ups.slice(0, lim) : ups.slice(-lim);
    const full = await XdcDB.app(a.id);
    return truncateHead(`${xdcBrief(a)}${full?.document ? ` · document: ${full.document}` : ''}\nShowing ${tail.length} of ${ups.length} update(s)${after ? ` after serial ${after}` : ''}. Senders: you@jade.vault = {{PARTNER_NAME}}, jade@jade.vault = you.\n` +
      tail.map(u => `#${u.serial} ${new Date(u.ts).toLocaleString()} from ${u.sender}${u.info ? ` · info: ${u.info}` : ''}${u.summary ? ` · summary: ${u.summary}` : ''}\n${JSON.stringify(u.payload)}`).join('\n') + (ups.length ? `\nNext time read since=${ups.at(-1).serial} for only new ones.` : ''));
  }
  if (act === 'send') {
    let payload = args.payload; if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch {} }
    if (payload === undefined) throw new Error('send needs payload (the JSON the app expects: read its updates or source first to learn the format)');
    const u = await xdcSendUpdate(a, { payload, info: args.info, summary: args.summary, document: args.document }, XDC_JADE);
    return `Sent update #${u.serial} to ${a.name} as jade@jade.vault.${XDC.session?.app.id === a.id ? ' The app is open and received it.' : ''}`;
  }
  if (act === 'files' || act === 'source') {
    const full = await XdcDB.app(a.id); const names = Object.keys(full.files);
    if (act === 'files' || !args.file) return `${a.name} files:\n${names.map(n => `- ${n} (${fmtKB(full.files[n].length)})`).join('\n')}\nRead one with action=source file=<name>.`;
    const d = full.files[String(args.file).replace(/^\.?\//, '')]; if (!d) throw new Error(`no file ${args.file}. Files: ${names.join(', ')}`);
    return isText(d.subarray(0, 4096)) ? truncateHead(dec.decode(d)) : `[binary file, ${fmtKB(d.length)}]`;
  }
  if (act === 'export') { const full = await XdcDB.app(a.id); const p = await xdcExportToVault(full, args.path ? vfs.norm(String(args.path), '/') : null); return `Saved ${a.name} as ${p}.`; }
  throw new Error(`unknown action ${act}: use list, install, open, read, send, files, source or export`);
}
