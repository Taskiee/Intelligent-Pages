import { ImageResponse } from "next/og";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#1b2530",
          borderRadius: 6,
          color: "#f4c04e",
          fontSize: 20,
          fontWeight: 700,
          fontFamily: "serif",
        }}
      >
        V
      </div>
    ),
    size
  );
}
