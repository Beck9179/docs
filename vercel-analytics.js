/**
 * Vercel Web Analytics Integration
 * This script initializes Vercel Web Analytics for the Mintlify documentation site.
 * 
 * The script is automatically loaded by Mintlify on every page.
 * Analytics data is sent to Vercel's analytics endpoint.
 * 
 * @see https://vercel.com/docs/analytics
 */

(function() {
  'use strict';
  
  // Check if already loaded to prevent duplicate initialization
  if (window.__VERCEL_ANALYTICS_LOADED__) {
    return;
  }
  window.__VERCEL_ANALYTICS_LOADED__ = true;

  // Initialize the Vercel Analytics queue
  window.va = window.va || function() {
    (window.vaq = window.vaq || []).push(arguments);
  };

  // Create and inject the Vercel Analytics script
  var script = document.createElement('script');
  script.src = 'https://cdn.vercel-insights.com/v1/script.js';
  script.defer = true;
  script.setAttribute('data-source', 'mintlify-docs');
  
  // Add error handling
  script.onerror = function() {
    console.warn('Vercel Analytics: Failed to load analytics script');
  };
  
  // Inject the script into the document
  if (document.head) {
    document.head.appendChild(script);
  } else {
    // Fallback if head is not yet available
    document.addEventListener('DOMContentLoaded', function() {
      document.head.appendChild(script);
    });
  }
})();
