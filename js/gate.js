/* Passphrase gate for the public (encrypted) explorer build. Added only by src/dl/p4_explorer/publish.py.
 * Every file under data/ is published as <file>.enc = 12-byte IV || AES-256-GCM ciphertext+tag, with the key
 * derived by PBKDF2-SHA256 from the passphrase (salt and iterations in data-crypto.json). This script asks for the
 * passphrase, checks it against data/check.enc, then transparently decrypts data/ requests made with fetch(),
 * data/ download links and data/ images, and finally loads js/app.js. The key stays in this tab's sessionStorage. */
(function () {
  "use strict";
  const realFetch = window.fetch.bind(window);
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const TYPES = { csv: "text/csv", json: "application/json", md: "text/markdown", png: "image/png",
    svg: "image/svg+xml", jpg: "image/jpeg", txt: "text/plain" };
  let key = null;

  const isData = (u) => { try { const p = new URL(u, location.href);
    return p.origin === location.origin && p.pathname.startsWith(new URL("data/", location.href).pathname); } catch (e) { return false; } };

  async function decryptUrl(u) {
    const r = await realFetch(new URL(u, location.href).href.split("#")[0] + ".enc");
    if (!r.ok) return new Response(null, { status: r.status });
    const buf = new Uint8Array(await r.arrayBuffer());
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key, buf.slice(12));
    const ext = (new URL(u, location.href).pathname.split(".").pop() || "").toLowerCase();
    return new Response(plain, { status: 200, headers: { "Content-Type": TYPES[ext] || "application/octet-stream" } });
  }

  function installHooks() {
    window.fetch = (input, init) => {
      const u = typeof input === "string" ? input : input.url;
      return isData(u) ? decryptUrl(u) : realFetch(input, init);
    };
    // download links such as <a href="data/2026/sources.csv" download>
    document.addEventListener("click", async (e) => {
      const a = e.target.closest && e.target.closest("a[href]");
      if (!a || !isData(a.getAttribute("href"))) return;
      e.preventDefault();
      const blob = await (await decryptUrl(a.getAttribute("href"))).blob();
      const t = document.createElement("a"); t.href = URL.createObjectURL(blob);
      t.download = a.getAttribute("download") || a.getAttribute("href").split("/").pop(); t.click();
    }, true);
    // images inside rendered methods documents
    const fixImg = async (img) => {
      const src = img.getAttribute("src"); if (!src || img.dataset.dec || !isData(src)) return;
      img.dataset.dec = "1"; img.src = URL.createObjectURL(await (await decryptUrl(src)).blob());
    };
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => {
      if (n.nodeType !== 1) return; if (n.tagName === "IMG") fixImg(n); n.querySelectorAll && n.querySelectorAll("img").forEach(fixImg);
    }))).observe(document.documentElement, { childList: true, subtree: true });
  }

  async function deriveKey(pass, cfg) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(cfg.salt), iterations: cfg.iterations, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
  }

  async function check(k) {
    const buf = new Uint8Array(await (await realFetch("data/check.enc")).arrayBuffer());
    try { await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, k, buf.slice(12)); return true; }
    catch (e) { return false; }
  }

  function start() {
    document.getElementById("gate")?.remove();
    installHooks();
    const s = document.createElement("script"); s.src = "js/app.js"; document.body.appendChild(s);
  }

  async function main() {
    if (!window.crypto || !crypto.subtle) { document.getElementById("gateMsg").textContent = "This page needs a secure (https) connection."; return; }
    const cfg = await (await realFetch("data-crypto.json")).json();
    const saved = sessionStorage.getItem("explorerKey");
    if (saved) {
      const k = await crypto.subtle.importKey("raw", b64(saved), "AES-GCM", true, ["decrypt"]);
      if (await check(k)) { key = k; return start(); }
      sessionStorage.removeItem("explorerKey");
    }
    const form = document.getElementById("gateForm"), msg = document.getElementById("gateMsg");
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); msg.textContent = "Checking…";
      const k = await deriveKey(document.getElementById("gatePass").value, cfg);
      if (!(await check(k))) { msg.textContent = "That passphrase is not correct."; return; }
      key = k; sessionStorage.setItem("explorerKey", toB64(await crypto.subtle.exportKey("raw", k))); start();
    });
    document.getElementById("gatePass").focus();
  }
  main();
})();
