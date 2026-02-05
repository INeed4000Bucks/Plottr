const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const app = express();
const port = 3001;

app.use(cors());
app.use(express.json());

// Serve static files from the React app build directory
app.use(express.static(path.join(__dirname, 'build')));

// Initialize SQLite database
const db = new sqlite3.Database('./story_planner.db', (err) => {
  if (err) {
    console.error('Error opening database:', err);
    process.exit(1);
  }
  console.log('Connected to SQLite database');
});

// Create tables if they don't exist
db.serialize(() => {
  // Projects table
  db.run(`CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);

  // Characters table
  db.run(`CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    project_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    description TEXT,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  )`);

  // Timelines table
  db.run(`CREATE TABLE IF NOT EXISTS timelines (
    id TEXT PRIMARY KEY,
    project_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    scene_count INTEGER DEFAULT 3,
    notes_content TEXT,
    timeline_rows TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  )`);

  // Timeline events table
  db.run(`CREATE TABLE IF NOT EXISTS timeline_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timeline_id TEXT NOT NULL,
    character_id TEXT NOT NULL,
    scene INTEGER NOT NULL,
    text TEXT NOT NULL,
    FOREIGN KEY (timeline_id) REFERENCES timelines(id) ON DELETE CASCADE,
    FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
  )`);
});

// PROJECTS ENDPOINTS
app.get('/api/projects', (req, res) => {
  db.all(`SELECT * FROM projects ORDER BY updated_at DESC`, (err, rows) => {
    if (err) {
      console.error('Error fetching projects:', err);
      return res.status(500).json({ error: 'Failed to fetch projects' });
    }
    res.json(rows);
  });
});

app.post('/api/projects', (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Project name is required' });
  }

  db.run(
    `INSERT INTO projects (name) VALUES (?)`,
    [name.trim()],
    function(err) {
      if (err) {
        console.error('Error creating project:', err);
        return res.status(500).json({ error: 'Failed to create project' });
      }
      
      const projectId = this.lastID;
      
      // Create default timeline and main-plot character for the new project
      const timelineId = `timeline-${Date.now()}`;
      
      db.serialize(() => {
        // Insert main-plot character
        db.run(
          `INSERT INTO characters (id, project_id, name, color, description) VALUES (?, ?, ?, ?, ?)`,
          ['main-plot', projectId, 'Main Plot', '#a8c5e2', '<p>The main storyline</p>']
        );
        
        // Insert default timeline
        db.run(
          `INSERT INTO timelines (id, project_id, name, scene_count, timeline_rows, notes_content) VALUES (?, ?, ?, ?, ?, ?)`,
          [timelineId, projectId, 'Main Timeline', 3, JSON.stringify(['main-plot']), ''],
          (err) => {
            if (err) {
              console.error('Error creating default timeline:', err);
              return res.status(500).json({ error: 'Failed to create project' });
            }
            res.json({ id: projectId, name: name.trim() });
          }
        );
      });
    }
  );
});

app.delete('/api/projects/:id', (req, res) => {
  const projectId = req.params.id;
  
  db.run(`DELETE FROM projects WHERE id = ?`, [projectId], (err) => {
    if (err) {
      console.error('Error deleting project:', err);
      return res.status(500).json({ error: 'Failed to delete project' });
    }
    res.json({ success: true });
  });
});

// CHARACTERS ENDPOINTS
app.get('/api/projects/:projectId/characters', (req, res) => {
  const projectId = req.params.projectId;
  
  db.all(
    `SELECT * FROM characters WHERE project_id = ?`,
    [projectId],
    (err, rows) => {
      if (err) {
        console.error('Error fetching characters:', err);
        return res.status(500).json({ error: 'Failed to fetch characters' });
      }
      res.json(rows);
    }
  );
});

app.post('/api/projects/:projectId/characters', (req, res) => {
  const projectId = req.params.projectId;
  const { id, name, color, description } = req.body;
  
  db.run(
    `INSERT INTO characters (id, project_id, name, color, description) VALUES (?, ?, ?, ?, ?)`,
    [id, projectId, name, color, description],
    (err) => {
      if (err) {
        console.error('Error creating character:', err);
        return res.status(500).json({ error: 'Failed to create character' });
      }
      res.json({ id, name, color, description });
    }
  );
});

app.put('/api/characters/:id', (req, res) => {
  const characterId = req.params.id;
  const { name, color, description } = req.body;
  
  db.run(
    `UPDATE characters SET name = ?, color = ?, description = ? WHERE id = ?`,
    [name, color, description, characterId],
    (err) => {
      if (err) {
        console.error('Error updating character:', err);
        return res.status(500).json({ error: 'Failed to update character' });
      }
      res.json({ success: true });
    }
  );
});

app.delete('/api/characters/:id', (req, res) => {
  const characterId = req.params.id;
  
  db.run(`DELETE FROM characters WHERE id = ?`, [characterId], (err) => {
    if (err) {
      console.error('Error deleting character:', err);
      return res.status(500).json({ error: 'Failed to delete character' });
    }
    res.json({ success: true });
  });
});

// TIMELINES ENDPOINTS
app.get('/api/projects/:projectId/timelines', (req, res) => {
  const projectId = req.params.projectId;
  
  db.all(
    `SELECT * FROM timelines WHERE project_id = ? ORDER BY created_at`,
    [projectId],
    (err, rows) => {
      if (err) {
        console.error('Error fetching timelines:', err);
        return res.status(500).json({ error: 'Failed to fetch timelines' });
      }
      
      // Parse timeline_rows from JSON
      const timelines = rows.map(row => ({
        ...row,
        timeline_rows: JSON.parse(row.timeline_rows || '[]')
      }));
      
      res.json(timelines);
    }
  );
});

app.post('/api/projects/:projectId/timelines', (req, res) => {
  const projectId = req.params.projectId;
  const { id, name, scene_count, timeline_rows } = req.body;
  
  db.run(
    `INSERT INTO timelines (id, project_id, name, scene_count, timeline_rows, notes_content) VALUES (?, ?, ?, ?, ?, ?)`,
    [id, projectId, name, scene_count, JSON.stringify(timeline_rows), ''],
    (err) => {
      if (err) {
        console.error('Error creating timeline:', err);
        return res.status(500).json({ error: 'Failed to create timeline' });
      }
      res.json({ id, name, scene_count, timeline_rows });
    }
  );
});

app.put('/api/timelines/:id', (req, res) => {
  const timelineId = req.params.id;
  const { scene_count, timeline_rows } = req.body;
  
  db.run(
    `UPDATE timelines SET scene_count = ?, timeline_rows = ? WHERE id = ?`,
    [scene_count, JSON.stringify(timeline_rows), timelineId],
    (err) => {
      if (err) {
        console.error('Error updating timeline:', err);
        return res.status(500).json({ error: 'Failed to update timeline' });
      }
      res.json({ success: true });
    }
  );
});

// TIMELINE EVENTS ENDPOINTS
app.get('/api/timelines/:timelineId/events', (req, res) => {
  const timelineId = req.params.timelineId;
  
  db.all(
    `SELECT * FROM timeline_events WHERE timeline_id = ?`,
    [timelineId],
    (err, rows) => {
      if (err) {
        console.error('Error fetching events:', err);
        return res.status(500).json({ error: 'Failed to fetch events' });
      }
      res.json(rows);
    }
  );
});

app.post('/api/timelines/:timelineId/events', (req, res) => {
  const timelineId = req.params.timelineId;
  const { character_id, scene, text } = req.body;
  
  db.run(
    `INSERT INTO timeline_events (timeline_id, character_id, scene, text) VALUES (?, ?, ?, ?)`,
    [timelineId, character_id, scene, text],
    function(err) {
      if (err) {
        console.error('Error creating event:', err);
        return res.status(500).json({ error: 'Failed to create event' });
      }
      res.json({ id: this.lastID, character_id, scene, text });
    }
  );
});

app.put('/api/events/:characterId/:scene', (req, res) => {
  const { characterId, scene } = req.params;
  const { timeline_id, text } = req.body;
  
  db.run(
    `UPDATE timeline_events SET text = ? WHERE timeline_id = ? AND character_id = ? AND scene = ?`,
    [text, timeline_id, characterId, scene],
    (err) => {
      if (err) {
        console.error('Error updating event:', err);
        return res.status(500).json({ error: 'Failed to update event' });
      }
      res.json({ success: true });
    }
  );
});

app.delete('/api/events/:timelineId/:characterId/:scene', (req, res) => {
  const { timelineId, characterId, scene } = req.params;
  
  db.run(
    `DELETE FROM timeline_events WHERE timeline_id = ? AND character_id = ? AND scene = ?`,
    [timelineId, characterId, scene],
    (err) => {
      if (err) {
        console.error('Error deleting event:', err);
        return res.status(500).json({ error: 'Failed to delete event' });
      }
      res.json({ success: true });
    }
  );
});

// NOTES ENDPOINTS
app.get('/api/timelines/:timelineId/notes', (req, res) => {
  const timelineId = req.params.timelineId;
  
  db.get(
    `SELECT notes_content FROM timelines WHERE id = ?`,
    [timelineId],
    (err, row) => {
      if (err) {
        console.error('Error fetching notes:', err);
        return res.status(500).json({ error: 'Failed to fetch notes' });
      }
      res.json({ content: row?.notes_content || '' });
    }
  );
});

app.post('/api/timelines/:timelineId/notes', (req, res) => {
  const timelineId = req.params.timelineId;
  const { content } = req.body;
  
  db.run(
    `UPDATE timelines SET notes_content = ? WHERE id = ?`,
    [content, timelineId],
    (err) => {
      if (err) {
        console.error('Error updating notes:', err);
        return res.status(500).json({ error: 'Failed to update notes' });
      }
      res.json({ success: true });
    }
  );
});

// Serve React app for any non-API routes (for client-side routing)
// This 404 handler catches all unmatched routes and serves the React app
app.use((req, res) => {
  // Only serve the React app if it's not an API route
  if (!req.path.startsWith('/api')) {
    const buildPath = path.join(__dirname, 'build', 'index.html');
    if (fs.existsSync(buildPath)) {
      res.sendFile(buildPath);
    } else {
      res.status(404).send(`
        <html>
          <head><title>Build Required</title></head>
          <body>
            <h1>React app not built</h1>
            <p>Please run <code>npm run build</code> to build the React app first.</p>
            <p>The API server is running on port ${port}. API endpoints are available at <code>/api/*</code></p>
          </body>
        </html>
      `);
    }
  } else {
    res.status(404).json({ error: 'API endpoint not found' });
  }
});

const server = app.listen(port, () => {
  console.log(`Story planner server listening at http://localhost:${port}`);
  console.log('Press Ctrl+C to stop the server');
});

// Keep the process alive
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Please stop the other server or use a different port.`);
    process.exit(1);
  } else {
    console.error('Server error:', err);
    process.exit(1);
  }
});

// Handle uncaught exceptions to prevent server from crashing silently
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Gracefully close database on exit
process.on('SIGINT', () => {
  console.log('\nShutting down server...');
  db.close((err) => {
    if (err) {
      console.error('Error closing database:', err);
    } else {
      console.log('Database connection closed');
    }
    process.exit(0);
  });
});