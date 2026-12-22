// Test aturan hari ulang tahun (dipakai ucapan otomatis HRIS & kartu ultah Great).
// Jalankan: node --test --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/ulangTahun.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { bulanTanggalLahir, ulangTahunPada } from "../src/lib/ulangTahun.ts";

test("tanggal lahir YYYY-MM-DD dibaca bulan & tanggalnya", () => {
  assert.deepEqual(bulanTanggalLahir("1995-12-21"), { bulan: 12, tanggal: 21 });
  assert.deepEqual(bulanTanggalLahir(" 2000-02-29 "), { bulan: 2, tanggal: 29 });
});

test("tanggal lahir kosong / nol / format lain diabaikan", () => {
  for (const nilai of [null, undefined, "", "0000-00-00", "1995-00-10", "1995-13-01", "21-12-1995", "abc"]) {
    assert.equal(bulanTanggalLahir(nilai), null, String(nilai));
    assert.equal(ulangTahunPada(nilai, "2026-12-21"), false, String(nilai));
  }
});

test("ulang tahun = bulan & tanggal sama, tahun lahir tidak berpengaruh", () => {
  assert.equal(ulangTahunPada("1995-12-21", "2026-12-21"), true);
  assert.equal(ulangTahunPada("1995-12-21", "2026-12-20"), false);
  assert.equal(ulangTahunPada("1995-12-21", "2026-11-21"), false);
  assert.equal(ulangTahunPada("1995-01-01", "2027-01-01"), true);
});

test("lahir 29 Februari: tahun kabisat tanggal 29, tahun biasa tanggal 28", () => {
  assert.equal(ulangTahunPada("2000-02-29", "2028-02-29"), true);
  assert.equal(ulangTahunPada("2000-02-29", "2028-02-28"), false);
  assert.equal(ulangTahunPada("2000-02-29", "2027-02-28"), true);
  assert.equal(ulangTahunPada("2000-02-29", "2027-03-01"), false);
  assert.equal(ulangTahunPada("2000-02-29", "2100-02-28"), true); // 2100 bukan kabisat
  assert.equal(ulangTahunPada("2000-02-28", "2027-02-28"), true);
});
