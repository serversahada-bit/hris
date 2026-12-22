// Test jam kirim Ucapan Ultah Otomatis.
// Jalankan: node --test --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/ucapanUltahJam.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { JAM_KIRIM_DEFAULT, PILIHAN_JAM, PILIHAN_MENIT, normalisasiJamKirim } from "../src/lib/ucapanUltahJam.ts";

test("jam kirim sah dinormalkan ke HH:MM", () => {
  assert.equal(normalisasiJamKirim("05:00:00"), "05:00"); // nilai TIME dari MySQL
  assert.equal(normalisasiJamKirim("11:00"), "11:00");
  assert.equal(normalisasiJamKirim("7:30"), "07:30");
  assert.equal(normalisasiJamKirim(" 13:05 "), "13:05");
  assert.equal(normalisasiJamKirim("00:00"), "00:00");
  assert.equal(normalisasiJamKirim("23:55"), "23:55");
  assert.equal(normalisasiJamKirim(JAM_KIRIM_DEFAULT), "05:00");
});

test("jam kirim tidak sah ditolak", () => {
  for (const nilai of [null, undefined, "", "24:00", "12:60", "11:03", "23:58", "jam 5", "1100", "-1:00"]) {
    assert.equal(normalisasiJamKirim(nilai), null, String(nilai));
  }
});

test("pilihan dropdown: 24 jam, menit kelipatan 5", () => {
  assert.equal(PILIHAN_JAM.length, 24);
  assert.equal(PILIHAN_JAM[0], "00");
  assert.equal(PILIHAN_JAM[23], "23");
  assert.deepEqual(PILIHAN_MENIT, ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"]);
});
