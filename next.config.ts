import type { NextConfig } from "next"

// The UI is a static export bundled into the Tauri app (frontendDist ../out): no server, no remote origin.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,
  // Phosphor ships thousands of icon modules: import only the ones used.
  experimental: { optimizePackageImports: ["@phosphor-icons/react"] },
}

export default nextConfig
