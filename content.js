// Initialize variables to store replacement settings
let replacementPairs = [];
let isActive = false;
let observer = null;

// Check if replacement is active on page load
chrome.storage.local.get(['replacementPairs', 'originalText', 'replacementText', 'isActive'], function(data) {
  if (data.isActive) {
    if (data.replacementPairs && data.replacementPairs.length > 0) {
      replacementPairs = data.replacementPairs;
      isActive = true;
      replaceTextInPage();
      setupObserver();
    } else if (data.originalText && data.replacementText) {
      // Backward compatibility
      replacementPairs = [{
        originalText: data.originalText,
        replacementText: data.replacementText
      }];
      isActive = true;
      replaceTextInPage();
      setupObserver();
    }
  }
});

// Listen for messages from popup
chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
  if (message.action === 'startReplacing') {
    // For backward compatibility
    if (message.originalText && message.replacementText) {
      replacementPairs = [{
        originalText: message.originalText,
        replacementText: message.replacementText
      }];
    } else if (message.replacementPairs) {
      replacementPairs = message.replacementPairs;
    }
    
    isActive = true;
    replaceTextInPage();
    setupObserver();
    
    // Send a response back to confirm receipt
    if (sendResponse) {
      sendResponse({success: true});
    }
  } else if (message.action === 'stopReplacing') {
    isActive = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    
    // Send a response back to confirm receipt
    if (sendResponse) {
      sendResponse({success: true});
    }
    
    location.reload(); // Reload the page to restore original text
  }
  
  // Return true to indicate we will send a response asynchronously
  return true;
});

// Function to replace text in the current page
function replaceTextInPage() {
  if (!isActive || replacementPairs.length === 0) return;
  
  try {
    // Process text nodes
    walkTextNodes(document.body, function(textNode) {
      let nodeValue = textNode.nodeValue;
      let modified = false;
      
      replacementPairs.forEach(pair => {
        if (pair.originalText && pair.replacementText) {
          try {
            const regex = new RegExp(escapeRegExp(pair.originalText), 'gi');
            if (nodeValue.match(regex)) {
              nodeValue = nodeValue.replace(regex, pair.replacementText);
              modified = true;
            }
          } catch (e) {
            console.warn('Error processing replacement pair:', pair, e);
          }
        }
      });
      
      if (modified) {
        textNode.nodeValue = nodeValue;
      }
    });
  } catch (e) {
    console.error('Error in replaceTextInPage:', e);
  }
  
  // Process attributes like title, aria-label, alt, placeholder
  const attributesToReplace = ['title', 'aria-label', 'alt', 'placeholder'];
  walkElements(document.body, function(element) {
    attributesToReplace.forEach(attr => {
      if (element.hasAttribute(attr)) {
        let value = element.getAttribute(attr);
        let modified = false;
        
        replacementPairs.forEach(pair => {
          if (pair.originalText && pair.replacementText) {
            const regex = new RegExp(escapeRegExp(pair.originalText), 'gi');
            if (value && value.match(regex)) {
              value = value.replace(regex, pair.replacementText);
              modified = true;
            }
          }
        });
        
        if (modified) {
          element.setAttribute(attr, value);
        }
      }
    });
  });
}

// Helper function to escape special characters in RegExp
function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Set up mutation observer to handle dynamic content
function setupObserver() {
  if (observer) {
    observer.disconnect();
  }
  
  observer = new MutationObserver(function(mutations) {
    let needsReplacement = false;
    
    mutations.forEach(function(mutation) {
      // Check for added nodes
      if (mutation.addedNodes && mutation.addedNodes.length > 0) {
        needsReplacement = true;
      }
      // Check for character data changes
      else if (mutation.type === 'characterData') {
        needsReplacement = true;
      }
    });
    
    if (needsReplacement) {
      replaceTextInPage();
    }
  });
  
  // Observe entire document for changes
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['title', 'aria-label', 'alt', 'placeholder']
  });
}

// Helper function to walk text nodes in the DOM
function walkTextNodes(node, func) {
  if (node.nodeType === 3) { // Text node
    func(node);
  } else {
    node = node.firstChild;
    while (node) {
      walkTextNodes(node, func);
      node = node.nextSibling;
    }
  }
}

// Helper function to walk elements
function walkElements(node, func) {
  if (node.nodeType === 1) { // Element node
    func(node);
    node = node.firstChild;
    while (node) {
      walkElements(node, func);
      node = node.nextSibling;
    }
  }
}