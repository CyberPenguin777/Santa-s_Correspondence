import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "La correspondencia de Santa : Escritorio cálido del Polo Norte";
export const size = {
  width: 1200,
  height: 630,
};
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
          justifyContent: "space-between",
          padding: "56px 64px",
          background:
            "radial-gradient(circle at 80% 35%, rgba(255, 184, 77, 0.32), transparent 46%), linear-gradient(135deg, #1A0C12 0%, #2E141C 58%, #471B24 100%)",
          color: "#FFF9F0",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "14px",
            fontSize: "22px",
            color: "#FFB84D",
            fontWeight: 600,
          }}
        >
          <div
            style={{
              width: "16px",
              height: "16px",
              borderRadius: "999px",
              background: "#FFB84D",
            }}
          />
          <span>Servicio postal del Polo Norte</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "820px" }}>
          <div style={{ fontSize: "64px", fontWeight: 700, lineHeight: 1.08, letterSpacing: "-1.5px" }}>
            La correspondencia de Santa
          </div>
          <div style={{ fontSize: "28px", lineHeight: 1.4, color: "#E6D5C3" }}>
            Escribe tu carta junto a la luz de la vela, envíala en un sobre sellado y descarga la respuesta de Santa.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255, 184, 77, 0.25)",
            paddingTop: "24px",
          }}
        >
          <div
            style={{
              display: "flex",
              padding: "12px 24px",
              borderRadius: "16px",
              background: "#A31B32",
              color: "#FFF9F0",
              fontSize: "22px",
              fontWeight: 600,
            }}
          >
            Enviar carta al Polo Norte
          </div>
          <div style={{ fontSize: "20px", color: "#E6D5C3" }}>CyberPenguin</div>
        </div>
      </div>
    ),
    { ...size }
  );
}
