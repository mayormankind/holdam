import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0e3b2e",
          position: "relative",
        }}
      >
        <div style={{ display: "flex", gap: 40 }}>
          <div style={{ width: 28, height: 108, borderRadius: 6, background: "#fbf6ec" }} />
          <div style={{ width: 28, height: 108, borderRadius: 6, background: "#fbf6ec" }} />
        </div>
        <div
          style={{
            position: "absolute",
            left: 28,
            right: 28,
            top: 76,
            height: 28,
            borderRadius: 14,
            background: "#f5a623",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div style={{ width: 18, height: 18, borderRadius: 9, background: "#0e3b2e" }} />
        </div>
      </div>
    ),
    { ...size },
  );
}
