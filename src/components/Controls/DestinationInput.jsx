import { useState } from "react";

function DestinationInput({ onSearch }) {
  const [query, setQuery] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!query.trim()) return;
    onSearch(query.trim());
    setQuery("");
  };

  return (
    <form className="search-form" onSubmit={handleSubmit}>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search address or enter lat,lng"
        aria-label="Destination search"
      />
      <button type="submit">Set destination</button>
    </form>
  );
}

export default DestinationInput;
