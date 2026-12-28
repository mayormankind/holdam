import { ImageResponse } from "next/og";

export const alt = "Holdam. Booking deposits neither side can run away with.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          background: "#0e3b2e",
          color: "#fbf6ec",
          padding: "72px 84px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div
            style={{
              width: 96,
              height: 96,
              borderRadius: 22,
              background: "#07271e",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
            }}
          >
            <div style={{ display: "flex", gap: 22 }}>
              <div style={{ width: 15, height: 58, borderRadius: 3, background: "#fbf6ec" }} />
              <div style={{ width: 15, height: 58, borderRadius: 3, background: "#fbf6ec" }} />
            </div>
            <div
              style={{
                position: "absolute",
                left: 14,
                right: 14,
                top: 41,
                height: 15,
                borderRadius: 8,
                background: "#f5a623",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div style={{ width: 9, height: 9, borderRadius: 5, background: "#07271e" }} />
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 800, letterSpacing: -2 }}>
            Holdam<span style={{ color: "#f5a623" }}>.</span>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 56,
            fontSize: 76,
            fontWeight: 800,
            lineHeight: 1.05,
            letterSpacing: -2,
            maxWidth: 980,
          }}
        >
          Booking deposits neither side can run away with.
        </div>
        <div style={{ display: "flex", marginTop: 36, fontSize: 30, color: "#fef3c7" }}>
          Locked on Stellar until the agreed rules open.
        </div>
      </div>
    ),
    { ...size },
  );
}
