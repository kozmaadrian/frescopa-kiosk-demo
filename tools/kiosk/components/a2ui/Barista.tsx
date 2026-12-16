export default function Barista({ onClose }: { onClose: () => void; [key: string]: unknown }) {
  return (
    <div className="barista" role="dialog" aria-label="Ask the barista">
      <header className="barista-head">
        <h2>Ask the barista</h2>
        <button type="button" className="ghost" onClick={onClose}>Close</button>
      </header>
      <p className="barista-note">
        The AI barista requires a server-side service. It is not connected in this static demo.
      </p>
    </div>
  );
}
