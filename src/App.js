import React, { useState, useRef, useEffect, useCallback } from 'react';
import Quill from 'quill';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';

import './App.css';

// The lightenHexColor function is still needed for the Blot definition here.
function lightenHexColor(hex, percent) {
  if (!hex || typeof hex !== 'string') return '#f0f0f0';
  hex = hex.replace(/^#/, '');
  let r = parseInt(hex.substring(0, 2), 16), g = parseInt(hex.substring(2, 4), 16), b = parseInt(hex.substring(4, 6), 16);
  const amount = percent / 100;
  r = Math.round(r + (255 - r) * amount); g = Math.round(g + (255 - g) * amount); b = Math.round(b + (255 - b) * amount);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

const BlockEmbed = Quill.import('blots/block/embed');

class ReferenceBlot extends BlockEmbed {
  static create(value) {
    const node = super.create();
    node.setAttribute('contenteditable', 'false');
    node.setAttribute('data-type', value.type);
    node.setAttribute('data-id', value.id);
    node.setAttribute('data-color', value.color);
    node.setAttribute('data-text', value.text);
    
    // Create the reference display
    const referenceDiv = document.createElement('div');
    referenceDiv.style.backgroundColor = lightenHexColor(value.color, 85);
    referenceDiv.style.borderLeft = `4px solid ${value.color}`;
    referenceDiv.style.padding = '8px 12px';
    referenceDiv.style.margin = '8px 0';
    referenceDiv.style.borderRadius = '4px';
    referenceDiv.style.cursor = 'pointer';
    referenceDiv.style.position = 'relative';
    
    // Add type indicator
    const typeSpan = document.createElement('span');
    typeSpan.style.fontSize = '11px';
    typeSpan.style.textTransform = 'uppercase';
    typeSpan.style.color = value.color;
    typeSpan.style.fontWeight = 'bold';
    typeSpan.textContent = value.type === 'character' ? 'Character' : 'Event';
    
    // Add the actual text
    const textSpan = document.createElement('span');
    textSpan.style.display = 'block';
    textSpan.style.marginTop = '4px';
    textSpan.textContent = value.text;
    
    referenceDiv.appendChild(typeSpan);
    referenceDiv.appendChild(textSpan);
    node.appendChild(referenceDiv);
    
    return node;
  }

  static value(domNode) {
    return {
      type: domNode.getAttribute('data-type'),
      id: domNode.getAttribute('data-id'),
      color: domNode.getAttribute('data-color'),
      text: domNode.getAttribute('data-text'),
    };
  }
}
ReferenceBlot.blotName = 'reference';
ReferenceBlot.tagName = 'div';
ReferenceBlot.className = 'reference-block';
Quill.register(ReferenceBlot);

function App() {
  const [projects, setProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [characters, setCharacters] = useState({});
  const [timelines, setTimelines] = useState({});
  const [activeTimelineId, setActiveTimelineId] = useState(null);
  const [activeTab, setActiveTab] = useState('Project');
  const [editingCell, setEditingCell] = useState(null);
  const [referenceToInsert, setReferenceToInsert] = useState(null);
  const [highlightedEvent, setHighlightedEvent] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const debounceTimeoutRef = useRef(null);

  // Load projects on mount
  useEffect(() => {
    loadProjects();
  }, []);

  const loadProjects = async () => {
    try {
      const response = await fetch('http://localhost:3001/api/projects');
      const data = await response.json();
      setProjects(data);
      if (data.length > 0 && !activeProjectId) {
        setActiveProjectId(data[0].id);
      }
    } catch (error) {
      console.error('Failed to load projects:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Load project data when active project changes
  useEffect(() => {
    if (activeProjectId) {
      loadProjectData(activeProjectId);
    }
  }, [activeProjectId]);

  const loadProjectData = async (projectId) => {
    try {
      // Load characters
      const charResponse = await fetch(`http://localhost:3001/api/projects/${projectId}/characters`);
      const charData = await charResponse.json();
      const charMap = {};
      charData.forEach(char => {
        charMap[char.id] = char;
      });
      setCharacters(charMap);

      // Load timelines
      const timelineResponse = await fetch(`http://localhost:3001/api/projects/${projectId}/timelines`);
      const timelineData = await timelineResponse.json();
      
      // Load events for each timeline
      const timelinesWithEvents = {};
      for (const timeline of timelineData) {
        const eventsResponse = await fetch(`http://localhost:3001/api/timelines/${timeline.id}/events`);
        const eventsData = await eventsResponse.json();
        
        // Organize events by character
        const eventsByCharacter = {};
        eventsData.forEach(event => {
          if (!eventsByCharacter[event.character_id]) {
            eventsByCharacter[event.character_id] = [];
          }
          eventsByCharacter[event.character_id].push({
            scene: event.scene,
            text: event.text
          });
        });
        
        timelinesWithEvents[timeline.id] = {
          name: timeline.name,
          events: eventsByCharacter,
          timelineRows: timeline.timeline_rows,
          sceneCount: timeline.scene_count,
          notesContent: timeline.notes_content || ''
        };
      }
      
      setTimelines(timelinesWithEvents);
      
      // Set active timeline if not set
      if (timelineData.length > 0 && !activeTimelineId) {
        setActiveTimelineId(timelineData[0].id);
      }
    } catch (error) {
      console.error('Failed to load project data:', error);
    }
  };

  // Create new project
  const handleCreateProject = async (name) => {
    try {
      const response = await fetch('http://localhost:3001/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      const newProject = await response.json();
      await loadProjects();
      setActiveProjectId(newProject.id);
      setActiveTab('Timeline');
    } catch (error) {
      console.error('Failed to create project:', error);
    }
  };

  // Delete project
  const handleDeleteProject = async (projectId) => {
    if (window.confirm('Are you sure you want to delete this project? This cannot be undone.')) {
      try {
        await fetch(`http://localhost:3001/api/projects/${projectId}`, {
          method: 'DELETE'
        });
        await loadProjects();
        if (projectId === activeProjectId) {
          setActiveProjectId(projects.find(p => p.id !== projectId)?.id || null);
        }
      } catch (error) {
        console.error('Failed to delete project:', error);
      }
    }
  };

  // Save notes with debouncing
  const saveNotes = useCallback((htmlContent) => {
    if (!activeTimelineId) return;
    
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }
    debounceTimeoutRef.current = setTimeout(async () => {
      try {
        await fetch(`http://localhost:3001/api/timelines/${activeTimelineId}/notes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: htmlContent }),
        });
        console.log("Notes saved successfully.");
      } catch (error) {
        console.error("Failed to save notes:", error);
      }
    }, 1500);
  }, [activeTimelineId]);

  // Update notes content
  const handleUpdateNotesContent = useCallback((content) => {
    setTimelines(prev => {
      const newTimelines = { ...prev };
      if (newTimelines[activeTimelineId]) {
        newTimelines[activeTimelineId] = { ...newTimelines[activeTimelineId], notesContent: content };
      }
      return newTimelines;
    });
    saveNotes(content);
  }, [activeTimelineId, saveNotes]);

  // Add character
  const handleAddCharacter = async (name) => {
    if (!name || !name.trim() || !activeProjectId) return;
    const newId = `char-${Date.now()}`;
    const newCharacter = { 
      id: newId, 
      name: name.trim(), 
      color: '#f4b183', 
      description: `<p>A new character.</p>` 
    };
    
    try {
      await fetch(`http://localhost:3001/api/projects/${activeProjectId}/characters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newCharacter)
      });
      
      setCharacters(prev => ({ ...prev, [newId]: newCharacter }));
      setTimelines(prevTimelines => {
        const newTimelines = { ...prevTimelines };
        for (const id in newTimelines) {
          newTimelines[id].events[newId] = [];
        }
        return newTimelines;
      });
      return newId;
    } catch (error) {
      console.error('Failed to add character:', error);
    }
  };

  // Delete character
  const handleDeleteCharacter = async (characterIdToDelete) => {
    if (window.confirm("Delete this character from the project? This cannot be undone.")) {
      try {
        await fetch(`http://localhost:3001/api/characters/${characterIdToDelete}`, {
          method: 'DELETE'
        });
        
        setCharacters(prev => {
          const newChars = { ...prev };
          delete newChars[characterIdToDelete];
          return newChars;
        });
        setTimelines(prevTimelines => {
          const newTimelines = { ...prevTimelines };
          for (const id in newTimelines) {
            delete newTimelines[id].events[characterIdToDelete];
            newTimelines[id].timelineRows = newTimelines[id].timelineRows.filter(rowId => rowId !== characterIdToDelete);
          }
          return newTimelines;
        });
      } catch (error) {
        console.error('Failed to delete character:', error);
      }
    }
  };

  // Update event
  const handleUpdateEvent = async (characterId, scene, newText, isCreating) => {
    if (!newText || !newText.trim() || !activeTimelineId) { 
      setEditingCell(null); 
      return; 
    }
    
    try {
      if (isCreating) {
        await fetch(`http://localhost:3001/api/timelines/${activeTimelineId}/events`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            character_id: characterId,
            scene,
            text: newText.trim()
          })
        });
      } else {
        await fetch(`http://localhost:3001/api/events/${characterId}/${scene}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            timeline_id: activeTimelineId,
            text: newText.trim()
          })
        });
      }
      
      setTimelines(prev => {
        const active = { ...prev[activeTimelineId] };
        const charEvents = [...(active.events[characterId] || [])];
        if (isCreating) {
          active.events[characterId] = [...charEvents, { scene, text: newText.trim() }];
        } else {
          active.events[characterId] = charEvents.map(event => 
            event.scene === scene ? { ...event, text: newText.trim() } : event
          );
        }
        return { ...prev, [activeTimelineId]: active };
      });
      setEditingCell(null);
    } catch (error) {
      console.error('Failed to update event:', error);
    }
  };

  // Update character color
  const handleUpdateCharacterColor = async (characterId, newColor) => {
    try {
      const character = characters[characterId];
      await fetch(`http://localhost:3001/api/characters/${characterId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: character.name,
          color: newColor,
          description: character.description
        })
      });
      
      setCharacters(prev => ({ 
        ...prev, 
        [characterId]: { ...prev[characterId], color: newColor } 
      }));
    } catch (error) {
      console.error('Failed to update character color:', error);
    }
  };

  // Add character to timeline
  const handleAddCharacterToTimeline = async (characterId) => {
    if (!activeTimelineId) return;
    
    setTimelines(prev => {
      const active = { ...prev[activeTimelineId] };
      if (!active.timelineRows.includes(characterId)) {
        active.timelineRows = [...active.timelineRows, characterId];
        
        // Save to database
        fetch(`http://localhost:3001/api/timelines/${activeTimelineId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scene_count: active.sceneCount,
            timeline_rows: active.timelineRows
          })
        });
        
        return { ...prev, [activeTimelineId]: active };
      }
      return prev;
    });
  };

  // Add scene
  const handleAddScene = async () => {
    if (!activeTimelineId) return;
    
    const newSceneCount = timelines[activeTimelineId].sceneCount + 1;
    
    try {
      await fetch(`http://localhost:3001/api/timelines/${activeTimelineId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scene_count: newSceneCount,
          timeline_rows: timelines[activeTimelineId].timelineRows
        })
      });
      
      setTimelines(prev => ({
        ...prev,
        [activeTimelineId]: { ...prev[activeTimelineId], sceneCount: newSceneCount }
      }));
    } catch (error) {
      console.error('Failed to add scene:', error);
    }
  };

  // Update character description
  const handleUpdateDescription = async (characterId, description) => {
    try {
      const character = characters[characterId];
      await fetch(`http://localhost:3001/api/characters/${characterId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: character.name,
          color: character.color,
          description
        })
      });
      
      setCharacters(prev => ({
        ...prev,
        [characterId]: { ...prev[characterId], description }
      }));
    } catch (error) {
      console.error('Failed to update character description:', error);
    }
  };

  // Add timeline
  const handleAddTimeline = async () => {
    const name = prompt("Enter a name for the new timeline:");
    if (name && name.trim() && activeProjectId) {
      const newTimelineId = `timeline-${Date.now()}`;
      const newTimelineEvents = {};
      Object.keys(characters).forEach(charId => {
        newTimelineEvents[charId] = [];
      });
      
      try {
        await fetch(`http://localhost:3001/api/projects/${activeProjectId}/timelines`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: newTimelineId,
            name: name.trim(),
            scene_count: 3,
            timeline_rows: ['main-plot']
          })
        });
        
        const newTimeline = {
          name: name.trim(),
          events: newTimelineEvents,
          timelineRows: ['main-plot'],
          sceneCount: 3,
          notesContent: ''
        };
        
        setTimelines(prev => ({ ...prev, [newTimelineId]: newTimeline }));
        setActiveTimelineId(newTimelineId);
      } catch (error) {
        console.error('Failed to add timeline:', error);
      }
    }
  };

  const handleSwitchTimeline = (timelineId) => {
    setActiveTimelineId(timelineId);
  };

  const handleAddReferenceToNotes = (refData) => {
    setActiveTab('Notes');
    setReferenceToInsert(refData);
  };

  const handleNavigateToReference = (refData) => {
    if (refData.type === 'character') {
      setActiveTab('Characters');
    } else if (refData.type === 'event') {
      setActiveTab('Timeline');
      setHighlightedEvent({ 
        charId: refData.id.split('-s-')[0], 
        scene: parseInt(refData.id.split('-s-')[1]) 
      });
      setTimeout(() => setHighlightedEvent(null), 2000);
    }
  };

  const onReferenceInserted = useCallback(() => {
    setReferenceToInsert(null);
  }, []);

  if (isLoading) {
    return <div className="loading-screen">Loading...</div>;
  }

  const activeTimeline = timelines[activeTimelineId];
  const activeProject = projects.find(p => p.id === activeProjectId);

  const charactersForDisplay = {};
  for (const charId in characters) {
    charactersForDisplay[charId] = {
      ...characters[charId],
      events: activeTimeline?.events[charId] || [],
    };
  }

  const allEventsForActiveTimeline = activeTimeline ? 
    Object.entries(activeTimeline.events).flatMap(([charId, events]) => 
      events.map(event => ({ 
        ...event, 
        charId, 
        charName: characters[charId]?.name, 
        color: characters[charId]?.color 
      }))
    ) : [];

  return (
    <div className="app-container">
      <Header 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        timelines={timelines} 
        activeTimelineId={activeTimelineId} 
        onSwitchTimeline={handleSwitchTimeline} 
        onAddTimeline={handleAddTimeline}
        projectName={activeProject?.name || 'No Project Selected'}
      />
      <div className="main-content">
        {activeTab === 'Project' && (
          <ProjectsView
            projects={projects}
            activeProjectId={activeProjectId}
            onSelectProject={setActiveProjectId}
            onCreateProject={handleCreateProject}
            onDeleteProject={handleDeleteProject}
            onNavigateToTimeline={() => setActiveTab('Timeline')}
          />
        )}
        {activeTab === 'Timeline' && activeTimeline && (
          <Timeline 
            key={activeTimelineId} 
            characters={charactersForDisplay} 
            timelineRows={activeTimeline.timelineRows} 
            sceneCount={activeTimeline.sceneCount} 
            editingCell={editingCell} 
            onSetEditingCell={setEditingCell} 
            onUpdateEvent={handleUpdateEvent} 
            onAddScene={handleAddScene} 
            onAddCharacter={handleAddCharacter} 
            onAddCharacterToTimeline={handleAddCharacterToTimeline} 
            onAddReferenceToNotes={handleAddReferenceToNotes} 
            highlightedEvent={highlightedEvent} 
          />
        )}
        {activeTab === 'Characters' && (
          <CharactersView 
            key={activeTimelineId} 
            characters={Object.values(characters).filter(c => c.id !== 'main-plot')} 
            onAddCharacter={handleAddCharacter} 
            onUpdateDescription={handleUpdateDescription} 
            onUpdateColor={handleUpdateCharacterColor} 
            onDeleteCharacter={handleDeleteCharacter} 
            onAddReferenceToNotes={handleAddReferenceToNotes} 
          />
        )}
        {activeTab === 'Notes' && activeTimeline && (
          <NotesView 
            key={activeTimelineId} 
            content={activeTimeline.notesContent} 
            onUpdateContent={handleUpdateNotesContent} 
            characters={Object.values(characters)} 
            allEvents={allEventsForActiveTimeline} 
            referenceToInsert={referenceToInsert} 
            onReferenceInserted={onReferenceInserted} 
            onNavigate={handleNavigateToReference} 
          />
        )}
      </div>
    </div>
  );
}

// New Projects View Component
const ProjectsView = ({ projects, activeProjectId, onSelectProject, onCreateProject, onDeleteProject, onNavigateToTimeline }) => {
  const [newProjectName, setNewProjectName] = useState('');

  const handleCreateProject = () => {
    if (newProjectName.trim()) {
      onCreateProject(newProjectName);
      setNewProjectName('');
    }
  };

  return (
    <div className="projects-view">
      <div className="projects-header">
        <h1>Projects</h1>
        <div className="new-project-form">
          <input
            type="text"
            placeholder="New project name..."
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreateProject()}
          />
          <button onClick={handleCreateProject}>Create New Project</button>
        </div>
      </div>
      
      <div className="projects-grid">
        {projects.map(project => (
          <div 
            key={project.id} 
            className={`project-card ${project.id === activeProjectId ? 'active' : ''}`}
            onClick={() => {
              onSelectProject(project.id);
              onNavigateToTimeline();
            }}
          >
            <h3>{project.name}</h3>
            <div className="project-meta">
              <span>Created: {new Date(project.created_at).toLocaleDateString()}</span>
              <span>Updated: {new Date(project.updated_at).toLocaleDateString()}</span>
            </div>
            <button 
              className="delete-project-btn"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteProject(project.id);
              }}
            >
              Delete
            </button>
          </div>
        ))}
      </div>
      
      {projects.length === 0 && (
        <div className="no-projects-placeholder">
          <p>No projects yet. Create your first project above!</p>
        </div>
      )}
    </div>
  );
};

// Updated Header component to show project name
const Header = ({ activeTab, setActiveTab, timelines, activeTimelineId, onSwitchTimeline, onAddTimeline, projectName }) => {
  const tabs = ['Project', 'Timeline', 'Outline', 'Notes', 'Characters', 'Places', 'Tags'];
  const enabledTabs = ['Project', 'Timeline', 'Characters', 'Notes'];
  
  return (
    <header className="app-header">
      <div className="header-left">
        <div className="project-title-container">
          <h1 className="project-title">{projectName}:</h1>
          {activeTab === 'Timeline' && (
            <TimelineSwitcher 
              timelines={timelines} 
              activeTimelineId={activeTimelineId} 
              onSwitchTimeline={onSwitchTimeline} 
              onAddTimeline={onAddTimeline} 
            />
          )}
        </div>
        <nav className="main-nav">
          {tabs.map(tab => (
            <button 
              key={tab} 
              className={`nav-tab ${activeTab === tab ? 'active' : ''}`} 
              onClick={() => setActiveTab(tab)} 
              disabled={!enabledTabs.includes(tab)}
            >
              {tab}
            </button>
          ))}
        </nav>
      </div>
      <div className="header-right">
        <span>Search</span>
        <span>Dashboard</span>
      </div>
    </header>
  );
};

// ... Include all the other components (TimelineSwitcher, AddCharacterDropdown, Timeline, etc.) unchanged from your original code ...
const TimelineSwitcher = ({ timelines, activeTimelineId, onSwitchTimeline, onAddTimeline }) => { const handleSelectChange = (e) => { if (e.target.value === 'add-new-timeline') { onAddTimeline(); } else { onSwitchTimeline(e.target.value); } }; return ( <select className="timeline-switcher" value={activeTimelineId} onChange={handleSelectChange}> {Object.entries(timelines).map(([id, timeline]) => ( <option key={id} value={id}>{timeline.name}</option> ))} <option value="add-new-timeline" className="add-timeline-option"> + Add New Timeline... </option> </select> ); };
const AddCharacterDropdown = ({ characters, timelineRows, onAddCharacter, onAddCharacterToTimeline }) => { const [isOpen, setIsOpen] = useState(false); const [newCharName, setNewCharName] = useState(''); const dropdownRef = useRef(null); const availableCharacters = Object.values(characters).filter(char => char.id !== 'main-plot' && !timelineRows.includes(char.id)); useEffect(() => { const handleClickOutside = (event) => { if (dropdownRef.current && !dropdownRef.current.contains(event.target)) { setIsOpen(false); } }; document.addEventListener("mousedown", handleClickOutside); return () => document.removeEventListener("mousedown", handleClickOutside); }, [dropdownRef]); const handleAddNew = () => { if (newCharName.trim()) { const newId = onAddCharacter(newCharName); onAddCharacterToTimeline(newId); setNewCharName(''); setIsOpen(false); } }; return ( <div className="add-character-dropdown-container" ref={dropdownRef}> <button className="add-character-button" onClick={() => setIsOpen(prev => !prev)}>+</button> {isOpen && ( <div className="dropdown-menu"> <div className="dropdown-section">Add Existing Character</div> {availableCharacters.length > 0 ? ( availableCharacters.map(char => ( <button key={char.id} className="dropdown-item" onClick={() => { onAddCharacterToTimeline(char.id); setIsOpen(false); }}> {char.name} </button> )) ) : ( <div className="dropdown-item-placeholder">No other characters exist</div> )} <div className="dropdown-divider"></div> <div className="dropdown-section">Create New Character</div> <div className="dropdown-input-group"> <input type="text" placeholder="New character name..." value={newCharName} onChange={e => setNewCharName(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAddNew()} /> <button onClick={handleAddNew}>Add</button> </div> </div> )} </div> ); };
const Timeline = ({ characters, timelineRows, sceneCount, editingCell, onSetEditingCell, onUpdateEvent, onAddScene, onAddCharacter, onAddCharacterToTimeline, onAddReferenceToNotes, highlightedEvent }) => { const sceneHeaders = Array.from({ length: sceneCount }, (_, i) => i + 1); return ( <main className="timeline-container"> <div className="timeline-grid" style={{ '--scene-count': sceneCount }}> <div className="grid-cell header-cell character-header-cell"></div> {sceneHeaders.map(sceneNum => (<div key={`header-${sceneNum}`} className="grid-cell header-cell scene-header-cell">Event {sceneNum}</div>))} <div className="grid-cell header-cell add-scene-cell"><button className="add-scene-button" onClick={onAddScene}>+</button></div> {timelineRows.map(charId => ( <TimelineRow key={charId} character={characters[charId]} sceneCount={sceneCount} editingCell={editingCell} onSetEditingCell={onSetEditingCell} onUpdateEvent={onUpdateEvent} onAddReferenceToNotes={onAddReferenceToNotes} isHighlighted={(scene) => highlightedEvent?.charId === charId && highlightedEvent?.scene === scene} /> ))} </div> <div className="add-character-area"> <AddCharacterDropdown characters={characters} timelineRows={timelineRows} onAddCharacter={onAddCharacter} onAddCharacterToTimeline={onAddCharacterToTimeline} /> </div> </main> ); };
const TimelineRow = ({ character, sceneCount, editingCell, onSetEditingCell, onUpdateEvent, onAddReferenceToNotes, isHighlighted }) => {
    if (!character) return null; 
    const sceneCells = Array.from({ length: sceneCount }, (_, i) => i + 1);
    
    const getEventRefData = (event) => ({ 
        type: 'event', 
        id: `${character.id}-s-${event.scene}`, 
        text: event.text, 
        color: character.color 
    });

    return ( <> <div className="grid-cell character-name-cell" style={{ '--line-color': character.color }}>{character.name}</div> {sceneCells.map(sceneNum => { const event = character.events.find(e => e.scene === sceneNum); const isEditing = editingCell?.characterId === character.id && editingCell?.scene === sceneNum; if (isEditing) { return (<div key={`${character.id}-${sceneNum}`} className="grid-cell event-cell"><EventEditor initialText={event ? event.text : ''} onSave={(newText) => onUpdateEvent(character.id, sceneNum, newText, !event)} onCancel={() => onSetEditingCell(null)}/></div>); } if (event) { const highlightClass = isHighlighted(event.scene) ? 'highlighted' : ''; return (<div key={`${character.id}-${sceneNum}`} className="grid-cell event-cell"><div className={`event-card ${highlightClass}`} style={{ backgroundColor: lightenHexColor(character.color, 80), borderColor: character.color }} onDoubleClick={() => onSetEditingCell({ characterId: character.id, scene: sceneNum })} title="Double-click to edit"><button className="add-reference-button" onClick={() => onAddReferenceToNotes(getEventRefData(event))}>^</button>{event.text}</div></div>); } return (<div key={`${character.id}-${sceneNum}`} className="grid-cell event-cell"><button className="add-event-button" onClick={() => onSetEditingCell({ characterId: character.id, scene: sceneNum })}>+</button></div>); })} <div className="grid-cell"></div> </> );
};
const EventEditor = ({ initialText, onSave, onCancel }) => { const [text, setText] = useState(initialText || ''); const textareaRef = useRef(null); useEffect(() => { textareaRef.current?.focus(); }, []); const handleSave = () => { onSave(text); }; return (<div className="event-editor"><textarea ref={textareaRef} value={text} onChange={e => setText(e.target.value)} placeholder="Enter event details..."></textarea><div className="event-editor-actions"><button onClick={handleSave}>Save</button><button onClick={onCancel}>Cancel</button></div></div>) };
const CharactersView = ({ characters, onAddCharacter, onUpdateDescription, onUpdateColor, onDeleteCharacter, onAddReferenceToNotes }) => { return ( <> <div className="characters-view-header"> <h1>Characters</h1> <button className="add-character-button-large" onClick={() => { const name = prompt("Enter new character's name:"); onAddCharacter(name); }}> + Add Character </button> </div> <div className="characters-view-container"> {characters.map(character => ( <CharacterCard key={character.id} character={character} onUpdateDescription={onUpdateDescription} onUpdateColor={onUpdateColor} onDeleteCharacter={onDeleteCharacter} onAddReferenceToNotes={onAddReferenceToNotes} /> ))} {characters.length === 0 && <div className="no-characters-placeholder">No characters yet. Click "Add Character".</div>} </div> </> ); };
const CharacterCard = ({ character, onUpdateDescription, onUpdateColor, onDeleteCharacter, onAddReferenceToNotes }) => { const [content, setContent] = useState(character.description); useEffect(() => { setContent(character.description); }, [character.description]); const handleBlur = () => { if (content !== character.description) { onUpdateDescription(character.id, content); } }; const modules = { toolbar: [ [{'header': [1,2,false]}], ['bold','italic','underline'], [{'list':'ordered'},{'list':'bullet'}], ['clean'] ] }; const getCharRefData = () => ({ type: 'character', id: character.id, text: character.name, color: character.color }); return ( <div className="character-card"> <div className="character-card-header" style={{ borderBottomColor: character.color }}> <h2 className="character-card-name">{character.name}</h2> <div className="character-card-actions"> <button className="add-reference-button" onClick={() => onAddReferenceToNotes(getCharRefData())}>^</button> <input type="color" className="character-color-picker" value={character.color} onChange={(e) => onUpdateColor(character.id, e.target.value)} title="Change character color" /> <button className="character-delete-button" onClick={() => onDeleteCharacter(character.id)} title="Delete character">×</button> </div> </div> <div className="character-card-editor"> <ReactQuill theme="snow" value={content} onChange={setContent} onBlur={handleBlur} modules={modules} /> </div> </div> ); };
const NotesView = ({ content, onUpdateContent, characters, allEvents, referenceToInsert, onReferenceInserted, onNavigate }) => {
    const quillRef = useRef(null);
    const popupRef = useRef(null);
    const [popupState, setPopupState] = useState({ isOpen: false, position: { top: 0, left: 0 }, data: [], trigger: null, startIndex: 0 });

    // START MODIFICATION: The definitive fix for the re-render bug.
    // This ref will track whether we should ignore the next onChange event.
    const shouldIgnoreChange = useRef(true);

    // This effect runs whenever the `content` prop changes from the outside (e.g., loading from file or switching tabs).
    // When it runs, we set our flag to `true`, telling the component to ignore the first `onChange` call
    // that Quill will fire immediately after rendering the new content.
    useEffect(() => {
        shouldIgnoreChange.current = true;
    }, [content]);
    // END MODIFICATION

    useEffect(() => {
        if (referenceToInsert && quillRef.current) {
            const quill = quillRef.current.getEditor();
            const range = quill.getSelection(true) || { index: quill.getLength(), length: 0 };
            quill.insertEmbed(range.index, 'reference', referenceToInsert, 'api');
            quill.insertText(range.index + 1, ' ', 'api');
            quill.setSelection(range.index + 2, 'silent');
            onReferenceInserted();
        }
    }, [referenceToInsert, onReferenceInserted]);
    
    useEffect(() => {
        const editor = quillRef.current?.getEditor().root;
        if (!editor) return;
        const handleClick = (e) => {
            const blot = Quill.find(e.target, true);
            if (blot instanceof ReferenceBlot) {
                const refData = ReferenceBlot.value(blot.domNode);
                onNavigate(refData);
            }
        };
        editor.addEventListener('click', handleClick);
        return () => editor.removeEventListener('click', handleClick);
    }, [onNavigate]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (popupRef.current && !popupRef.current.contains(event.target)) {
                setPopupState(prev => ({ ...prev, isOpen: false }));
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleTextChange = (value, delta, source, editor) => {
        // START MODIFICATION: Check and update the flag.
        if (shouldIgnoreChange.current) {
            shouldIgnoreChange.current = false; // Unset the flag and ignore this change.
            return;
        }
        // All subsequent changes will be processed normally.
        onUpdateContent(value);
        // END MODIFICATION

        if (source === 'user') {
            const quill = quillRef.current.getEditor();
            const selection = quill.getSelection();
            if (selection && selection.length === 0) {
                const [line, offset] = quill.getLine(selection.index);
                const text = line.domNode.innerText.substring(0, offset);
                const atMatch = /@([\w\s]*)$/.exec(text); // Fix: Allow spaces in @ mentions
                const hashMatch = /#([\w\s]*)$/.exec(text);
                let match, triggerChar;
                if (atMatch) { [match, triggerChar] = [atMatch, '@']; } 
                else if (hashMatch) { [match, triggerChar] = [hashMatch, '#']; }
                if (match) {
                    const searchTerm = match[1];
                    const triggerIndex = selection.index - searchTerm.length - 1;
                    const bounds = quill.getBounds(triggerIndex);
                    const list = triggerChar === '@'
                        ? characters.filter(c => c.id !== 'main-plot' && c.name.toLowerCase().includes(searchTerm.toLowerCase()))
                        : allEvents.filter(e => e.text.toLowerCase().includes(searchTerm.toLowerCase()));
                    if (list.length > 0) {
                        setPopupState({ isOpen: true, position: { top: bounds.bottom + 5, left: bounds.left }, data: list.slice(0, 7), trigger: triggerChar, startIndex: triggerIndex });
                    } else {
                        setPopupState(p => ({ ...p, isOpen: false }));
                    }
                } else {
                    setPopupState(p => ({ ...p, isOpen: false }));
                }
            }
        }
    };

    const handleMentionSelect = (item) => {
        const quill = quillRef.current.getEditor();
        const { startIndex, trigger } = popupState;
        const refData = { type: trigger === '@' ? 'character' : 'event', id: trigger === '@' ? item.id : `${item.charId}-s-${item.scene}`, text: item.name || item.text, color: item.color, };
        const selection = quill.getSelection();
        const deleteLength = selection.index - startIndex;
        quill.deleteText(startIndex, deleteLength, 'api');
        quill.insertEmbed(startIndex, 'reference', refData, 'api');
        quill.insertText(startIndex + 1, ' ', 'api');
        quill.setSelection(startIndex + 2, 'silent');
        setPopupState({ isOpen: false, data: [], position: {}, trigger: null, startIndex: 0 });
    };

    const modules = { toolbar: [ [{ 'header': [1, 2, 3, false] }], ['bold', 'italic', 'underline', 'strike'], [{'list': 'ordered'}, {'list': 'bullet'}], ['link'], ['clean'] ], };

    return (
        <div className="notes-view-container">
            <ReactQuill ref={quillRef} theme="snow" value={content} onChange={handleTextChange} modules={modules} />
            {popupState.isOpen && (
                <div ref={popupRef} className="mention-popup" style={{ top: popupState.position.top, left: popupState.position.left }}>
                    {popupState.data.map(item => (
                        <div key={item.id || `${item.charId}-${item.scene}`} className="mention-item" onMouseDown={(e) => e.preventDefault()} onClick={() => handleMentionSelect(item)}>
                            {popupState.trigger === '@' ? <strong>{item.name}</strong> : <><small>{item.charName}:</small> "{item.text}"</>}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default App;