// Set badge colors immediately
chrome.action.setBadgeBackgroundColor({ color: '#22c55e' });

// Initialize extension state when installed
chrome.runtime.onInstalled.addListener(function() {
  chrome.storage.local.set({
    replacementPairs: [],
    domainPattern: '*.yourdemo.com',
    isActive: false
  });
  
  // Clear badge initially
  chrome.action.setBadgeText({ text: '' });
});

// Helper function to check if URL matches domain pattern
function matchesDomainPattern(url, pattern) {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname;
    
    // Convert wildcard pattern to regex
    const regexPattern = pattern
      .replace(/\./g, '\\.')  // Escape dots
      .replace(/\*/g, '.*');  // Convert * to .*
    
    const regex = new RegExp('^' + regexPattern + '$', 'i');
    return regex.test(hostname);
  } catch (e) {
    console.error('Error matching domain pattern:', e);
    return false;
  }
}

// Helper function to inject content script
async function injectContentScript(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['content.js']
    });
    return true;
  } catch (e) {
    console.error('Failed to inject content script:', e);
    return false;
  }
}

// Listen for tab updates to reapply text replacement
chrome.tabs.onUpdated.addListener(async function(tabId, changeInfo, tab) {
  if (changeInfo.status === 'complete' && tab.url) {
    chrome.storage.local.get(['isActive', 'replacementPairs', 'originalText', 'replacementText', 'domainPattern'], async function(data) {
      // Update badge based on state (keep single icon)
      if (data.isActive) {
        chrome.action.setBadgeText({ text: ' ' });
      } else {
        chrome.action.setBadgeText({ text: '' });
      }
      
      if (data.isActive && data.domainPattern) {
        // Check if current tab matches domain pattern
        if (!matchesDomainPattern(tab.url, data.domainPattern)) {
          return; // Skip if domain doesn't match
        }
        
        // Inject content script first
        const injected = await injectContentScript(tabId);
        if (!injected) {
          return;
        }
        
        // Small delay to ensure content script is ready
        setTimeout(() => {
          // Handle both old and new format
          if (data.replacementPairs && data.replacementPairs.length > 0) {
            try {
              chrome.tabs.sendMessage(tabId, {
                action: 'startReplacing',
                replacementPairs: data.replacementPairs
              }, function(response) {
                // Ignore errors - they're expected when content script isn't ready
                if (chrome.runtime.lastError) {
                  console.log('Tab not ready yet, will retry on next navigation');
                }
              });
            } catch (e) {
              console.error('Error sending message to tab:', e);
            }
          } else if (data.originalText && data.replacementText) {
            // Backward compatibility
            try {
              chrome.tabs.sendMessage(tabId, {
                action: 'startReplacing',
                originalText: data.originalText,
                replacementText: data.replacementText
              }, function(response) {
                if (chrome.runtime.lastError) {
                  console.log('Tab not ready yet, will retry on next navigation');
                }
              });
            } catch (e) {
              console.error('Error sending message to tab:', e);
            }
          }
        }, 100);
      }
    });
  }
});

// Listen for messages from the popup
chrome.runtime.onMessage.addListener(async function(message, sender, sendResponse) {
  if (message.action === 'updateIconState') {
    // Update badge based on active state (keep single icon)
    if (message.isActive) {
      chrome.action.setBadgeText({ text: ' ' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
    sendResponse({success: true});
  } else if (message.action === 'activateReplacement') {
    // Handle activation from popup
    try {
      const tabs = await chrome.tabs.query({active: true, currentWindow: true});
      if (tabs && tabs.length > 0) {
        const tab = tabs[0];
        
        // Check if current tab matches domain pattern
        if (matchesDomainPattern(tab.url, message.domainPattern)) {
          // Inject content script
          const injected = await injectContentScript(tab.id);
          if (injected) {
            // Small delay to ensure content script is ready
            setTimeout(() => {
              chrome.tabs.sendMessage(tab.id, {
                action: 'startReplacing',
                replacementPairs: message.replacementPairs
              }, function(response) {
                if (chrome.runtime.lastError) {
                  console.log('Message sending failed:', chrome.runtime.lastError.message);
                }
              });
            }, 100);
          }
        }
      }
      sendResponse({success: true});
    } catch (error) {
      console.error('Error activating replacement:', error);
      sendResponse({success: false, error: error.message});
    }
  } else if (message.action === 'deactivateReplacement') {
    // Handle deactivation from popup
    try {
      const tabs = await chrome.tabs.query({active: true, currentWindow: true});
      if (tabs && tabs.length > 0) {
        chrome.tabs.sendMessage(tabs[0].id, {
          action: 'stopReplacing'
        }, function(response) {
          if (chrome.runtime.lastError) {
            console.log('Message sending failed:', chrome.runtime.lastError.message);
          }
        });
      }
      sendResponse({success: true});
    } catch (error) {
      console.error('Error deactivating replacement:', error);
      sendResponse({success: false, error: error.message});
    }
  }
  return true;
});