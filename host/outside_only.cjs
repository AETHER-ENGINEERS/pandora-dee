// Pages someone else asked her to open (a link in their Vector or Discord chat) are read only from the open internet:
// never the house's own network, the tailnet, this computer, or a name that only means something at home. The host
// reads pages from inside the house, so without this a link to a home address would let a stranger look around it.
// Each redirect is checked again. (A name that changes its address between the check and the read is not caught.)

'use strict';
const dns = require('node:dns').promises;
const net = require('node:net');

const v4 = (ip) => ip.split('.').reduce((n, p) => n * 256 + Number(p), 0);
const in4 = (ip, base, bits) => (v4(ip) >>> 0) >>> (32 - bits) === (v4(base) >>> 0) >>> (32 - bits);
const HOME4 = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]];

/** True for an address that belongs to a home, a tailnet, this computer, or no one (not the open internet). */
function homeAddress(ip) {
  const s = String(ip).toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (net.isIPv4(s)) return HOME4.some(([b, n]) => in4(s, b, n));
  if (!net.isIPv6(s)) return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (mapped) return homeAddress(mapped[1]);
  return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s);
}

const HOME_NAMES = /(^|\.)(localhost|local|lan|home|internal|intranet|corp|ts\.net|home\.arpa)$/i;

/** Throws unless the address is on the open internet. */
async function checkOutside(href) {
  const u = new URL(href);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https pages.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host.includes('.') && !net.isIP(host)) throw new Error('That address only means something on a home network; links from other people open on the open internet only.');
  if (HOME_NAMES.test(host)) throw new Error('That address only means something on a home network; links from other people open on the open internet only.');
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (!ips.length || ips.some(homeAddress)) throw new Error('That address is on a home network, not the open internet; links from other people open on the open internet only.');
}

/** fetch(), with every hop (the first address and each redirect) checked first. */
async function fetchOutside(fetchFn, href, init = {}, hops = 5) {
  let url = href;
  for (let i = 0; i <= hops; i++) {
    await checkOutside(url);
    const r = await fetchFn(url, { ...init, redirect: 'manual' });
    const to = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!to) return r;
    url = new URL(to, url).href;
  }
  throw new Error('Too many redirects.');
}

module.exports = { homeAddress, checkOutside, fetchOutside };
