import { ImageResponse } from "next/og";
import { profile } from "@/data/portfolio";

export const alt = `${profile.name}: ${profile.role}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 96,
          background: "#0b0c11",
          color: "#f1eee7",
        }}
      >
        <div style={{ fontSize: 96, letterSpacing: -3 }}>{profile.name}</div>
        <div style={{ marginTop: 28, fontSize: 40, color: "#f87a72" }}>{profile.role}</div>
        <div style={{ marginTop: 64, fontSize: 30, color: "#b0aa9f" }}>wmakino.com</div>
      </div>
    ),
    size,
  );
}
