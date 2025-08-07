function App() {
  return (
    <div className="min-h-screen bg-white text-gray-900 flex flex-col items-center justify-center p-8">
      <img
        src="/long-and-thick-cover-photo.jpg"
        alt="Podcast Cover"
        className="w-64 h-64 mb-6 rounded-lg shadow-lg"
      />

      <h1 className="text-4xl font-bold mb-4 text-center">
        The Long & Thick Podcast
      </h1>

      <p className="text-lg mb-6 max-w-xl text-center">
        A deep, meaningful (and sometimes hilarious) look into wellness, lifting,
        mental health, and the real talk you didn't know you needed.
      </p>

      <div className="flex gap-4">
        <a
          href="https://spotify.com"
          target="_blank"
          rel="noopener noreferrer"
          className="bg-green-500 text-white px-6 py-2 rounded hover:bg-green-600"
        >
          Listen on Spotify
        </a>

        <a
          href="https://apple.com"
          target="_blank"
          rel="noopener noreferrer"
          className="bg-gray-800 text-white px-6 py-2 rounded hover:bg-gray-900"
        >
          Apple Podcasts
        </a>
      </div>
    </div>
  );
}

export default App;
