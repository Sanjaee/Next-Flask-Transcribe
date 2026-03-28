import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  reactStrictMode: true,
  images: {
    domains: [
      "res.cloudinary.com",
      "i.pinimg.com",
      "via.placeholder.com",
      "axiomtrading.sfo3.cdn.digitaloceanspaces.com",
      "localhost",
      "localhost:5000",
      "avatars.githubusercontent.com",
      "lh3.googleusercontent.com", // Google profile pictures
      "googleusercontent.com", // Other Google image domains
    ],
  },
};

export default nextConfig;
