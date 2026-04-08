import { FormEvent, useMemo, useState } from "react";

type AnalyzeResult = {
  threat: "Low" | "High";
  description: string;
  message: string;
  fileName: string;
  n8nTriggered: boolean;
  videoUrl: string | null;
};

function App() {
  const [file, setFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResult | null>(null);

  const buttonLabel = useMemo(() => {
    if (isSubmitting) return "Analyzing...";
    return "Upload and Analyze";
  }, [isSubmitting]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setResult(null);

    if (!file) {
      setError("Please select an image or video file.");
      return;
    }

    try {
      setIsSubmitting(true);
      const formData = new FormData();
      formData.append("file", file);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 45000);

      const response = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        throw new Error(payload?.error || "Upload failed. Try again.");
      }

      const payload = (await response.json()) as AnalyzeResult;
      setResult(payload);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setError("Processing timeout. Try a shorter clip or upload again.");
      } else {
        setError(err instanceof Error ? err.message : "Unexpected error");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="page-wrap">
      <section className="panel">
        <p className="eyebrow">Intelligent Watcher</p>
        <h1>UPLOAD VIDEO</h1>
        <p className="subtitle">
          Upload one image or video. Backend analyzes it and sends high-threat
          alerts to your n8n webhook.
        </p>
        <p className="subtitle">Video AI detection runs on CPU and can take around 20-30 seconds.</p>

        <form className="upload-form" onSubmit={onSubmit}>
          <input
            className="file-input"
            type="file"
            accept="image/*,video/*"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
            }}
          />
          <button className="submit-btn" type="submit" disabled={isSubmitting}>
            {buttonLabel}
          </button>
        </form>

        {error ? <p className="error-box">{error}</p> : null}

        {isSubmitting ? <p className="subtitle">Analyzing... please wait.</p> : null}
      </section>
    </main>
  );
}

export default App;
