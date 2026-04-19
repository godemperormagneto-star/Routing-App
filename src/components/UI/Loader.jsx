function Loader({ message }) {
  return (
    <div className="ui-overlay loader-overlay">
      <div className="loader-card">
        <div className="spinner" />
        <div>{message}</div>
      </div>
    </div>
  );
}

export default Loader;
