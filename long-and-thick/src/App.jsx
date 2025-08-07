function App() {
  return (
    <div className="hero">
      <div className="container">
        <div className="hero-content">
          <img
            src="/long-and-thick-cover-photo.jpg"
            alt="Podcast Cover"
            className="podcast-cover"
          />

          <h1>
            The Long & Thick Podcast
          </h1>

          <p className="hero-description">
            A deep, meaningful (and sometimes hilarious) look into wellness, lifting,
            mental health, and the real talk you didn't know you needed.
          </p>

          <div className="platform-buttons">
            <a
              href="https://www.youtube.com/@TheLongThickPodcast"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-youtube"
            >
              Youtube
            </a>

            <a
              href="https://open.spotify.com/show/2UeHpUXYpt1Cd0QLHPg4cq?si=9ade532980164179"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-spotify"
            >
              Listen on Spotify
            </a>

            <a
              href="https://podcasts.apple.com/us/podcast/the-long-thick-podcast/id1800602580?l=ar"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-apple"
            >
              Apple Podcasts
            </a>

          </div>
        </div>
      </div>
    </div>
  );
}

export default App;