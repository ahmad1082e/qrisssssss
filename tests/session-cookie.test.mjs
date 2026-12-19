/**
 * Tes helper cookie sesi HttpOnly.
 * Mengikuti gaya tests/webhook-secret-encryption.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

function loadTsModule(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const fn = vm.runInThisContext(
    `(function(exports, require, module, __filename, __dirname) { ${outputText}\n})`,
  );
  fn(mod.exports, require, mod, fullPath, path.dirname(fullPath));
  return mod.exports;
}

const lib = loadTsModule("src/lib/session-cookie.server.ts");

test("parseCookieHeader: menangani format normal, spasi, dan rusak", () => {
  assert.deepEqual(lib.parseCookieHeader("a=1; b=2"), { a: "1", b: "2" });
  assert.deepEqual(lib.parseCookieHeader("a=hello%20world; b=val"), { a: "hello world", b: "val" });
  assert.deepEqual(lib.parseCookieHeader("  a = 1 ;b=2  "), { a: "1", b: "2" });
  assert.deepEqual(lib.parseCookieHeader("tanpasamadengan; valid=1"), { valid: "1" });
  assert.deepEqual(lib.parseCookieHeader("=tanpakey; valid=2"), { valid: "2" });
  assert.deepEqual(lib.parseCookieHeader(""), {});
  assert.deepEqual(lib.parseCookieHeader(null), {});
});

test("readSessionAccessTokenFromCookieHeader: validasi JWT dasar", () => {
  const validToken = "eyJhbGci.eyJleHAiOjEyM30.signature";
  const cookie = `falyzx_sb_access=${validToken}; other=1`;
  assert.equal(lib.readSessionAccessTokenFromCookieHeader(cookie), validToken);
  
  // Invalid format
  assert.equal(lib.readSessionAccessTokenFromCookieHeader("falyzx_sb_access=not-a-jwt"), null);
  assert.equal(lib.readSessionAccessTokenFromCookieHeader("falyzx_sb_access=a.b"), null);
  assert.equal(lib.readSessionAccessTokenFromCookieHeader("falyzx_sb_access=a.b.c.d"), null);
  assert.equal(lib.readSessionAccessTokenFromCookieHeader("falyzx_sb_access=.."), null);
  
  // Terlalu panjang
  const longToken = "a.".repeat(4100) + "b";
  assert.equal(lib.readSessionAccessTokenFromCookieHeader(`falyzx_sb_access=${longToken}`), null);
});

test("serializeSessionCookie: memuat atribut keamanan wajib", () => {
  const s1 = lib.serializeSessionCookie("falyzx_sb_access", "token123");
  assert.ok(s1.includes("falyzx_sb_access=token123"));
  assert.ok(s1.includes("HttpOnly"));
  assert.ok(s1.includes("SameSite=Lax"));
  assert.ok(s1.includes("Path=/"));
  assert.ok(!s1.includes("Secure"));
  assert.ok(!s1.includes("Max-Age"));

  const s2 = lib.serializeSessionCookie("falyzx_sb_access", "token123", { maxAgeSeconds: 3600, secure: true });
  assert.ok(s2.includes("Secure"));
  assert.ok(s2.includes("Max-Age=3600"));
});

test("clearSessionCookie: menghapus cookie dengan Max-Age=0", () => {
  const s = lib.clearSessionCookie("falyzx_sb_access");
  assert.ok(s.includes("falyzx_sb_access="));
  assert.ok(s.includes("Max-Age=0"));
  assert.ok(s.includes("HttpOnly"));
});

test("isSecureRequestUrl: deteksi https", () => {
  assert.equal(lib.isSecureRequestUrl("https://falyzx.com/api"), true);
  assert.equal(lib.isSecureRequestUrl("http://falyzx.com/api"), false);
  assert.equal(lib.isSecureRequestUrl("HTTPS://EXAMPLE.COM"), true);
  assert.equal(lib.isSecureRequestUrl(null), false);
});

test("accessTokenMaxAgeSeconds: hitung sisa umur dari payload JWT", () => {
  const now = Math.floor(Date.now() / 1000);
  
  const createFakeToken = (exp) => {
    const payloadObj = { exp, sub: "user123" };
    const payloadBase64 = Buffer.from(JSON.stringify(payloadObj))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=/g, "");
    return `header.${payloadBase64}.signature`;
  };

  const futureToken = createFakeToken(now + 100);
  assert.equal(lib.accessTokenMaxAgeSeconds(futureToken, now), 100);

  const pastToken = createFakeToken(now - 10);
  assert.equal(lib.accessTokenMaxAgeSeconds(pastToken, now), null);

  const noExpToken = "header.eyjzdWIiOiIxMjMifQ.signature"; // {"sub":"123"}
  assert.equal(lib.accessTokenMaxAgeSeconds(noExpToken, now), null);

  assert.equal(lib.accessTokenMaxAgeSeconds("invalid.token", now), null);
});

test("isValidJwtShape: validasi format JWT", () => {
  assert.equal(lib.isValidJwtShape("a.b.c"), true);
  assert.equal(lib.isValidJwtShape("eyJhbGci.eyJleHAiOjEyM30.signature"), true);
  
  assert.equal(lib.isValidJwtShape(""), false);
  assert.equal(lib.isValidJwtShape(null), false);
  assert.equal(lib.isValidJwtShape("not-a-jwt"), false);
  assert.equal(lib.isValidJwtShape("a.b"), false);
  assert.equal(lib.isValidJwtShape("a.b.c.d"), false);
  assert.equal(lib.isValidJwtShape(".."), false);
  assert.equal(lib.isValidJwtShape("a. .c"), false);
  
  const longToken = "a.".repeat(4100) + "b";
  assert.equal(lib.isValidJwtShape(longToken), false);
});

test("buildSessionCookieHeaders: buat array header cookie", () => {
  const now = Math.floor(Date.now() / 1000);
  const payloadObj = { exp: now + 3600 };
  const payloadBase64 = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const token = `header.${payloadBase64}.signature`;

  // Access saja
  const h1 = lib.buildSessionCookieHeaders({ accessToken: token });
  assert.equal(h1.length, 1);
  assert.ok(h1[0].includes("falyzx_sb_access="));
  assert.ok(h1[0].includes("Max-Age=3600"));

  // Access + Refresh + Secure
  const h2 = lib.buildSessionCookieHeaders({ 
    accessToken: token, 
    refreshToken: "refresh123", 
    secure: true 
  });
  assert.equal(h2.length, 2);
  assert.ok(h2[0].includes("falyzx_sb_access="));
  assert.ok(h2[0].includes("Secure"));
  assert.ok(h2[1].includes("falyzx_sb_refresh=refresh123"));
  assert.ok(h2[1].includes("Max-Age=2592000"));
  assert.ok(h2[1].includes("Secure"));
});

test("buildClearSessionCookieHeaders: buat array header hapus cookie", () => {
  const h = lib.buildClearSessionCookieHeaders({ secure: true });
  assert.equal(h.length, 2);
  assert.ok(h[0].includes("falyzx_sb_access="));
  assert.ok(h[0].includes("Max-Age=0"));
  assert.ok(h[0].includes("Secure"));
  assert.ok(h[1].includes("falyzx_sb_refresh="));
  assert.ok(h[1].includes("Max-Age=0"));
});
