export default process.env.NEXT_PUBLIC_JUDGE === "1"
  ? { output: "export", devIndicators: false }
  : {
      devIndicators: false,
      async rewrites() {
        return [
          {
            source: "/api/v1/:path*",
            destination:
              (process.env.API_URL || "http://127.0.0.1:8000") +
              "/api/v1/:path*",
          },
        ];
      },
    };
