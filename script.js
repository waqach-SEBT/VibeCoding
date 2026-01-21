"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("keyword-form");
  const baseKeywordInput = document.getElementById("base-keyword");
  const generateButton = document.getElementById("generate-btn");
  const clearButton = document.getElementById("clear-btn");
  const copyButton = document.getElementById("copy-btn");
  const loadingIndicator = document.getElementById("loading-indicator");
  const statusMessage = document.getElementById("status-message");
  const resultsList = document.getElementById("results-list");
  const keywordCount = document.getElementById("keyword-count");
  const emptyState = document.getElementById("empty-state");
  const countrySelect = document.getElementById("country-select");

  let currentResults = [];

  const alphabet = Array.from({ length: 26 }, (_, i) =>
    String.fromCharCode(97 + i)
  );
  const numbers = Array.from({ length: 10 }, (_, i) => String(i));

  // Read the selected radio option value for expansion mode.
  const getSelectedMode = () => {
    const selected = document.querySelector(
      "input[name='expansion-mode']:checked"
    );
    return selected ? selected.value : "alpha";
  };

  // Build the suffix list based on the selected mode.
  const getSuffixesForMode = (mode) => {
    switch (mode) {
      case "numeric":
        return numbers;
      case "alphanumeric":
        return [...alphabet, ...numbers];
      case "alpha":
      default:
        return alphabet;
    }
  };

  // Read country + language values for localized suggestions.
  const getCountrySettings = () => {
    if (!countrySelect) {
      return { countryCode: "GLOBAL", language: "en" };
    }

    const selectedOption = countrySelect.options[countrySelect.selectedIndex];
    const countryCode = selectedOption ? selectedOption.value : "GLOBAL";
    const language =
      selectedOption && selectedOption.dataset
        ? selectedOption.dataset.language
        : "en";

    return { countryCode, language };
  };

  // Turn the base keyword and suffixes into full queries.
  const buildQueries = (baseKeyword, mode) => {
    const suffixes = getSuffixesForMode(mode);
    return suffixes.map((suffix) => `${baseKeyword} ${suffix}`);
  };

  // Update UI state to show loading and prevent double submits.
  const setLoading = (isLoading) => {
    loadingIndicator.hidden = !isLoading;
    generateButton.disabled = isLoading;
    clearButton.disabled = isLoading;
  };

  // Display a helpful status message below the form.
  const setStatus = (message) => {
    statusMessage.textContent = message;
  };

  // Render results into the list and update count.
  const renderResults = (results) => {
    resultsList.innerHTML = "";
    keywordCount.textContent = results.length.toString();
    copyButton.disabled = results.length === 0;
    emptyState.hidden = results.length > 0;

    results.forEach((keyword) => {
      const item = document.createElement("li");
      item.textContent = keyword;
      resultsList.appendChild(item);
    });
  };

  // Reset the results list and status text.
  const resetResults = () => {
    currentResults = [];
    renderResults(currentResults);
    setStatus("");
  };

  // Fetch suggestions from Google Autocomplete for one query.
  const fetchSuggestions = async (query, countryCode, language) => {
    const url = new URL(
      "https://suggestqueries.google.com/complete/search"
    );
    url.searchParams.set("client", "firefox");
    url.searchParams.set("q", query);

    if (language) {
      url.searchParams.set("hl", language);
    }

    if (countryCode && countryCode !== "GLOBAL") {
      url.searchParams.set("gl", countryCode);
    }

    const response = await fetch(url.toString(), {
      method: "GET",
      mode: "cors",
    });
    if (!response.ok) {
      throw new Error("Suggestion request failed");
    }

    const data = await response.json();
    if (!Array.isArray(data) || !Array.isArray(data[1])) {
      return [];
    }

    return data[1];
  };

  // Fetch suggestions for all queries and merge unique results.
  const fetchAllSuggestions = async (queries, countryCode, language) => {
    const settledResults = await Promise.allSettled(
      queries.map((query) => fetchSuggestions(query, countryCode, language))
    );

    const combined = new Set();
    let failedRequests = 0;

    settledResults.forEach((result) => {
      if (result.status === "fulfilled") {
        result.value.forEach((suggestion) => combined.add(suggestion));
      } else {
        failedRequests += 1;
      }
    });

    return {
      keywords: Array.from(combined).sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: "base" })
      ),
      failedRequests,
    };
  };

  const copyToClipboard = async (text) => {
    if (!text) {
      setStatus("There are no keywords to copy yet.");
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied to clipboard.");
    } catch (error) {
      // Fallback for browsers that block clipboard access without gestures.
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "true");
      textarea.style.position = "absolute";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
      setStatus("Copied to clipboard.");
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const baseKeyword = baseKeywordInput.value.trim();

    if (!baseKeyword) {
      setStatus("Please enter a base keyword to generate suggestions.");
      return;
    }

    resetResults();
    setLoading(true);
    setStatus("Generating suggestions...");

    try {
      const mode = getSelectedMode();
      const queries = buildQueries(baseKeyword, mode);
      const { countryCode, language } = getCountrySettings();
      const { keywords, failedRequests } = await fetchAllSuggestions(
        queries,
        countryCode,
        language
      );

      currentResults = keywords;
      renderResults(currentResults);

      if (keywords.length === 0) {
        setStatus("No suggestions found. Try a different keyword.");
      } else if (failedRequests > 0) {
        setStatus(
          "Some requests failed. Try again for a full set of suggestions."
        );
      } else {
        setStatus("Suggestions ready.");
      }
    } catch (error) {
      setStatus(
        "Unable to reach Google suggestions. Please check your connection."
      );
    } finally {
      setLoading(false);
    }
  });

  clearButton.addEventListener("click", () => {
    resetResults();
  });

  copyButton.addEventListener("click", () => {
    const textToCopy = currentResults.join("\n");
    copyToClipboard(textToCopy);
  });
});
