function ErrorBanner({ message, onClose }) {
  if (!message) return null;

  return (
    <div className="ui-overlay error-overlay">
      <div className="error-card">
        <span>{message}</span>
        <button type="button" onClick={onClose}>
          ✕
        </button>
      </div>
    </div>
  );
}

export default ErrorBanner;
