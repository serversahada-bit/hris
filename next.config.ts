import type { NextConfig } from "next";

// Zona waktu server: WIB (GMT+7)
process.env.TZ = "Asia/Jakarta";

const nextConfig: NextConfig = {
  // Mode dev (npm run dev) menolak file JS dari alamat selain localhost, sehingga dari PC lain
  // halaman tampil tapi tombol (mis. Login) tidak jalan. Izinkan alamat jaringan lokal. Tidak berpengaruh di production.
  allowedDevOrigins: ["192.168.*.*"],
  experimental: {
    serverActions: {
      bodySizeLimit: "25mb",
    },
  },
};

export default nextConfig;
