function StartButton({ onStart, disabled }) {
  return (
    <button className="start-button" type="button" onClick={onStart} disabled={disabled}>
      Start navigation
    </button>
  );
}

export default StartButton;
