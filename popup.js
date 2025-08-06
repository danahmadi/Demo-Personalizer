document.addEventListener('DOMContentLoaded', function() {
  const toggleButton = document.getElementById('toggleButton');
  const addReplacementButton = document.getElementById('addReplacementButton');
  const replacementsContainer = document.getElementById('replacements-container');
  const statusElement = document.getElementById('status');
  const statusLed = document.getElementById('statusLed');
  const domainPatternInput = document.getElementById('domainPattern');
  const domainFavicon = document.getElementById('domainFavicon');
  const jsonConfigEditor = document.getElementById('jsonConfigEditor');
  const applyJsonButton = document.getElementById('applyJsonButton');
  const copyJsonButton = document.getElementById('copyJsonButton');
  const jsonStatus = document.getElementById('jsonStatus');
  let replacementPairCount = 1; // Start with 1 replacement pair
  let isActive = false; // Track active state

  // Function to extract a representative domain from a pattern
  function extractDomainFromPattern(pattern) {
    if (!pattern) return null;
    
    // Remove protocol if present
    pattern = pattern.replace(/^https?:\/\//, '');
    
    // Handle wildcard patterns
    if (pattern.includes('*')) {
      // Convert *.example.com to example.com
      pattern = pattern.replace(/^\*\./, '');
    }
    
    // Remove path, query, and fragment
    pattern = pattern.split('/')[0].split('?')[0].split('#')[0];
    
    // Basic domain validation
    if (pattern && pattern.includes('.') && !pattern.includes(' ')) {
      return pattern;
    }
    
    return null;
  }

  // Function to update favicon display
  function updateDomainFavicon(pattern) {
    const domain = extractDomainFromPattern(pattern);
    
    if (domain) {
      // Try higher quality favicon services in order of preference
      const faviconSources = [
        `https://icons.duckduckgo.com/ip3/${domain}.ico`, // DuckDuckGo - often higher quality
        `https://www.google.com/s2/favicons?domain=${domain}&sz=64`, // Google with higher resolution
        `https://${domain}/favicon.ico` // Direct favicon from domain
      ];
      
      let currentSourceIndex = 0;
      
      function tryNextSource() {
        if (currentSourceIndex < faviconSources.length) {
          domainFavicon.src = faviconSources[currentSourceIndex];
          domainFavicon.style.display = 'block';
          domainFavicon.alt = `${domain} favicon`;
          
          domainFavicon.onerror = function() {
            currentSourceIndex++;
            if (currentSourceIndex < faviconSources.length) {
              tryNextSource();
            } else {
              domainFavicon.style.display = 'none';
            }
          };
          
          domainFavicon.onload = function() {
            // Successfully loaded
            domainFavicon.onerror = null;
            domainFavicon.onload = null;
          };
        } else {
          domainFavicon.style.display = 'none';
        }
      }
      
      tryNextSource();
    } else {
      domainFavicon.style.display = 'none';
    }
  }

  // Load saved values if they exist
  chrome.storage.local.get(['replacementPairs', 'originalText', 'replacementText', 'isActive', 'domainPattern'], function(data) {
    if (data.replacementPairs && data.replacementPairs.length > 0) {
      // Remove the default pair
      replacementsContainer.innerHTML = '';
      replacementPairCount = 0;
      
      // Add all saved pairs
      data.replacementPairs.forEach(pair => {
        addReplacementPair(pair.originalText, pair.replacementText);
      });
    } else if (data.originalText && data.replacementText) {
      // For backward compatibility
      document.querySelector('#originalText-0').value = data.originalText;
      document.querySelector('#replacementText-0').value = data.replacementText;
    }
    
    // Load saved domain pattern
    if (data.domainPattern) {
      domainPatternInput.value = data.domainPattern;
    }
    
    // Update favicon for initial domain pattern
    updateDomainFavicon(domainPatternInput.value);
    
    isActive = data.isActive || false;
    updateStatusDisplay(isActive);
    
    // Notify background script to update icon based on current state
    chrome.runtime.sendMessage({
      action: 'updateIconState',
      isActive: isActive
    });
  });

  // Domain pattern input change handler
  domainPatternInput.addEventListener('input', function() {
    updateDomainFavicon(domainPatternInput.value);
  });

  // JSON configuration functions
  function loadCurrentConfigToJson() {
    chrome.storage.local.get(['replacementPairs', 'domainPattern'], function(data) {
      const config = {
        domainPattern: data.domainPattern || '*.yourdemo.com',
        replacementPairs: data.replacementPairs || []
      };
      
      jsonConfigEditor.value = JSON.stringify(config, null, 2);
      showJsonStatus('Configuration loaded successfully', 'success');
    });
  }

  function applyJsonConfiguration() {
    try {
      const configText = jsonConfigEditor.value.trim();
      if (!configText) {
        showJsonStatus('Please enter a configuration', 'error');
        return;
      }

      const config = JSON.parse(configText);
      
      // Validate configuration structure
      if (!validateConfiguration(config)) {
        return;
      }

      // Save to storage (preserving current active state)
      chrome.storage.local.get(['isActive'], function(currentData) {
        chrome.storage.local.set({
          replacementPairs: config.replacementPairs || [],
          domainPattern: config.domainPattern || '*.yourdemo.com',
          isActive: currentData.isActive || false  // Preserve current active state
        }, function() {
          showJsonStatus('Configuration saved successfully!', 'success');
          
          // Return to main content after successful save
          setTimeout(() => {
            configPanel.classList.add('hidden');
            mainContent.classList.remove('hidden');
            location.reload();
          }, 1000);
        });
      });

    } catch (error) {
      showJsonStatus('Invalid JSON format: ' + error.message, 'error');
    }
  }

  function validateConfiguration(config) {
    // Check if config is an object
    if (typeof config !== 'object' || config === null) {
      showJsonStatus('Configuration must be a valid JSON object', 'error');
      return false;
    }

    // Validate domainPattern
    if (config.domainPattern !== undefined && typeof config.domainPattern !== 'string') {
      showJsonStatus('domainPattern must be a string', 'error');
      return false;
    }

    // Validate replacementPairs
    if (config.replacementPairs !== undefined) {
      if (!Array.isArray(config.replacementPairs)) {
        showJsonStatus('replacementPairs must be an array', 'error');
        return false;
      }

      for (let i = 0; i < config.replacementPairs.length; i++) {
        const pair = config.replacementPairs[i];
        if (typeof pair !== 'object' || pair === null) {
          showJsonStatus(`replacementPairs[${i}] must be an object`, 'error');
          return false;
        }
        if (typeof pair.originalText !== 'string' || typeof pair.replacementText !== 'string') {
          showJsonStatus(`replacementPairs[${i}] must have originalText and replacementText as strings`, 'error');
          return false;
        }
      }
    }

    return true;
  }

  function showJsonStatus(message, type) {
    jsonStatus.textContent = message;
    jsonStatus.className = `json-status ${type}`;
    jsonStatus.classList.remove('hidden');
    
    // Auto-hide after 5 seconds for success messages
    if (type === 'success') {
      setTimeout(() => {
        jsonStatus.classList.add('hidden');
      }, 5000);
    }
  }

  // Copy configuration to clipboard
  function copyJsonConfiguration() {
    const configText = jsonConfigEditor.value.trim();
    if (!configText) {
      showJsonStatus('No configuration to copy', 'error');
      return;
    }

    navigator.clipboard.writeText(configText).then(function() {
      // Change button text to "Copied!"
      copyJsonButton.textContent = 'Copied!';
      
      // Reset button text back to "Copy" after 2 seconds
      setTimeout(() => {
        copyJsonButton.textContent = 'Copy';
      }, 2000);
    }).catch(function(err) {
      // Fallback for older browsers
      try {
        jsonConfigEditor.select();
        document.execCommand('copy');
        // Change button text to "Copied!"
        copyJsonButton.textContent = 'Copied!';
        
        // Reset button text back to "Copy" after 2 seconds
        setTimeout(() => {
          copyJsonButton.textContent = 'Copy';
        }, 2000);
      } catch (fallbackErr) {
        showJsonStatus('Failed to copy to clipboard', 'error');
      }
    });
  }

  // JSON button event handlers
  copyJsonButton.addEventListener('click', copyJsonConfiguration);
  applyJsonButton.addEventListener('click', applyJsonConfiguration);

  // Load current config when the panel is opened
  const configToggleButton = document.getElementById('configToggleButton');
  const configPanel = document.getElementById('configPanel');
  const mainContent = document.getElementById('mainContent');
  
  function saveCurrentUIToStorage(callback) {
    // Collect all replacement pairs from the UI
    const replacementPairs = [];
    const pairElements = document.querySelectorAll('.replacement-pair');
    
    pairElements.forEach(pairElement => {
      const originalText = pairElement.querySelector('.originalText').value.trim();
      const replacementText = pairElement.querySelector('.replacementText').value.trim();
      
      if (originalText && replacementText) {
        replacementPairs.push({
          originalText,
          replacementText
        });
      }
    });
    
    // Get domain pattern
    const domainPattern = domainPatternInput.value.trim() || '*.yourdemo.com';
    
    // Save to storage (preserving current active state)
    chrome.storage.local.get(['isActive'], function(currentData) {
      chrome.storage.local.set({
        replacementPairs: replacementPairs,
        domainPattern: domainPattern,
        isActive: currentData.isActive || false
      }, callback);
    });
  }

  configToggleButton.addEventListener('click', function() {
    const isHidden = configPanel.classList.contains('hidden');
    
    if (isHidden) {
      // First save current UI state to storage, then show config panel
      saveCurrentUIToStorage(function() {
        configPanel.classList.remove('hidden');
        mainContent.classList.add('hidden');
        loadCurrentConfigToJson();
      });
    } else {
      // Hide config panel, show main content
      configPanel.classList.add('hidden');
      mainContent.classList.remove('hidden');
    }
  });

  // Add replacement pair button click handler
  addReplacementButton.addEventListener('click', function() {
    addReplacementPair();
  });

  // Event delegation for remove buttons
  replacementsContainer.addEventListener('click', function(event) {
    // Check if the clicked element is the remove button or its child (the SVG or path)
    const removeBtn = event.target.closest('.remove-btn');
    if (removeBtn && !removeBtn.disabled) {
      const pairElement = removeBtn.closest('.replacement-pair');
      if (pairElement && replacementsContainer.children.length > 1) {
        pairElement.remove();
      }
    }
  });

  // Toggle button click handler
  toggleButton.addEventListener('click', function() {
    if (isActive) {
      // Deactivate
      chrome.storage.local.set({isActive: false}, function() {
        isActive = false;
        updateStatusDisplay(false);
        
        // Notify background script to update icon
        chrome.runtime.sendMessage({
          action: 'updateIconState',
          isActive: false
        });
        
        // Notify background script to deactivate replacement
        chrome.runtime.sendMessage({
          action: 'deactivateReplacement'
        }, function(response) {
          if (chrome.runtime.lastError) {
            console.log('Background script communication failed:', chrome.runtime.lastError.message);
          }
        });
      });
    } else {
      // Activate
      // Collect all replacement pairs
      const replacementPairs = [];
      const pairElements = document.querySelectorAll('.replacement-pair');
      
      pairElements.forEach(pairElement => {
        const originalText = pairElement.querySelector('.originalText').value.trim();
        const replacementText = pairElement.querySelector('.replacementText').value.trim();
        
        if (originalText && replacementText) {
          replacementPairs.push({
            originalText,
            replacementText
          });
        }
      });
      
      if (replacementPairs.length === 0) {
        showStatus('Please enter at least one valid replacement pair.', 'error');
        // Clear error message after 3 seconds
        setTimeout(() => showStatus('', ''), 3000);
        return;
      }
      
      // Get domain pattern
      const domainPattern = domainPatternInput.value.trim();
      if (!domainPattern) {
        showStatus('Please enter a domain pattern.', 'error');
        setTimeout(() => showStatus('', ''), 3000);
        return;
      }
      
      // Save values and set active state
      chrome.storage.local.set({
        replacementPairs: replacementPairs,
        domainPattern: domainPattern,
        isActive: true
      }, function() {
        isActive = true;
        updateStatusDisplay(true);
        
        // Notify background script to update icon
        chrome.runtime.sendMessage({
          action: 'updateIconState',
          isActive: true
        });
        
        // Notify background script to inject content script and start replacement
        chrome.runtime.sendMessage({
          action: 'activateReplacement',
          replacementPairs: replacementPairs,
          domainPattern: domainPattern
        }, function(response) {
          if (chrome.runtime.lastError) {
            console.log('Background script communication failed:', chrome.runtime.lastError.message);
          }
        });
      });
    }
  });

  // Function to add a new replacement pair to the UI
  function addReplacementPair(originalText = '', replacementText = '') {
    const pairId = replacementPairCount++;
    const pairElement = document.createElement('div');
    pairElement.className = 'replacement-pair';
    
    // First pair doesn't have a remove button
    if (pairId === 0 || replacementsContainer.children.length === 0) {
      pairElement.innerHTML = `
        <div class="form-group">
          <label for="originalText-${pairId}">Find:</label>
          <input type="text" class="originalText" id="originalText-${pairId}" placeholder="e.g., Hooli" value="${originalText}">
        </div>
        <div class="form-group">
          <label for="replacementText-${pairId}">Replace with:</label>
          <input type="text" class="replacementText" id="replacementText-${pairId}" placeholder="e.g., Pied Piper" value="${replacementText}">
        </div>
      `;
      pairElement.classList.add('first-pair');
    } else {
      // Additional pairs have remove buttons
      pairElement.innerHTML = `
        <div class="form-group">
          <label for="originalText-${pairId}">Find:</label>
          <input type="text" class="originalText" id="originalText-${pairId}" placeholder="e.g., Hooli" value="${originalText}">
        </div>
        <div class="form-group">
          <label for="replacementText-${pairId}">Replace with:</label>
          <input type="text" class="replacementText" id="replacementText-${pairId}" placeholder="e.g., Pied Piper" value="${replacementText}">
        </div>
        <button class="remove-btn">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="delete-icon">
            <path fill-rule="evenodd" d="M16.5 4.478v.227a48.816 48.816 0 013.878.512.75.75 0 11-.256 1.478l-.209-.035-1.005 13.07a3 3 0 01-2.991 2.77H8.084a3 3 0 01-2.991-2.77L4.087 6.66l-.209.035a.75.75 0 01-.256-1.478A48.567 48.567 0 017.5 4.705v-.227c0-1.564 1.213-2.9 2.816-2.951a52.662 52.662 0 013.369 0c1.603.051 2.815 1.387 2.815 2.951zm-6.136-1.452a51.196 51.196 0 013.273 0C14.39 3.05 15 3.684 15 4.478v.113a49.488 49.488 0 00-6 0v-.113c0-.794.609-1.428 1.364-1.452zm-.355 5.945a.75.75 0 10-1.5.058l.347 9a.75.75 0 101.499-.058l-.346-9zm5.48.058a.75.75 0 10-1.498-.058l-.347 9a.75.75 0 001.5.058l.345-9z" clip-rule="evenodd" />
          </svg>
        </button>
      `;
    }
    
    replacementsContainer.appendChild(pairElement);
  }

  // We no longer need this function since we don't render a remove button for the first pair
  // and all other pairs always have an enabled remove button
  function updateRemoveButtons() {
    // This function is kept for compatibility but no longer needs to do anything
  }

  function updateStatusDisplay(active) {
    if (active) {
      // Clear the status text - indicator light shows status
      showStatus('', '');
      toggleButton.textContent = 'Deactivate';
      toggleButton.classList.add('active');
      statusLed.classList.add('active');
      
      // Disable all text fields and remove buttons including domain pattern
      const textInputs = document.querySelectorAll('.originalText, .replacementText, #domainPattern');
      textInputs.forEach(input => {
        input.disabled = true;
      });
      
      // Disable remove buttons
      const removeButtons = document.querySelectorAll('.remove-btn');
      removeButtons.forEach(btn => {
        btn.disabled = true;
      });
      
      // Hide add button instead of just disabling it
      document.querySelector('.add-replacement').style.display = 'none';

      // Add a class to the containers to visually indicate read-only state
      replacementsContainer.classList.add('read-only');
      document.querySelector('.domain-setting').classList.add('read-only');
    } else {
      // Clear the status text - button state shows status
      showStatus('', '');
      toggleButton.textContent = 'Activate';
      toggleButton.classList.remove('active');
      statusLed.classList.remove('active');
      
      // Enable all text fields including domain pattern
      const textInputs = document.querySelectorAll('.originalText, .replacementText, #domainPattern');
      textInputs.forEach(input => {
        input.disabled = false;
      });
      
      // Re-enable remove buttons (except for the first pair)
      const removeButtons = document.querySelectorAll('.remove-btn');
      if (removeButtons.length > 0) {
        for (let i = 0; i < removeButtons.length; i++) {
          removeButtons[i].disabled = false;
        }
      }
      
      // Show add button
      document.querySelector('.add-replacement').style.display = 'flex';

      // Remove the read-only class
      replacementsContainer.classList.remove('read-only');
      document.querySelector('.domain-setting').classList.remove('read-only');
    }
  }

  function showStatus(message, type) {
    if (message) {
      statusElement.textContent = message;
      statusElement.className = type;
      statusElement.classList.remove('hidden');
    } else {
      statusElement.textContent = '';
      statusElement.className = 'hidden';
    }
  }
});