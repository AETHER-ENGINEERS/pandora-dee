// Pages someone else asked her to open (a link in their Vector or Discord chat) are read only from the open internet:
// never the house's own network, the tailnet, this computer, or a name that only means something at home. The host
// reads pages from inside the house, so without this a link to a home address would let a stranger look around it.
// Each redirect is checked again. (A name that changes its address between the check and the read is not caught.)

'use strict';
const dns = require('node:dns').promises;
const net = require('node:net');
// one list of the house's own addresses for the whole host: her browser's guard keeps it (host/browser.cjs)
const { homeAddress: houseAddress } = require('./browser.cjs');

/** True for an address that belongs to a home, a tailnet, this computer, or no one (not the open internet). */
function homeAddress(ip) {
  return houseAddress(String(ip).toLowerCase().replace(/^\[|\]$/g, ''));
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
