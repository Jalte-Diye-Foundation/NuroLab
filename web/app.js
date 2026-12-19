const form = document.querySelector("#connection-form");
const serverUrl = document.querySelector("#server-url");
const testButton = document.querySelector("#test-button");
const continueButton = document.querySelector("#continue-button");
const status = document.querySelector("#status");
const statusText = document.querySelector("#status-text");

let connected = false;

function setStatus(state, message) {
  status.className = `status${state ? ` ${state}` : ""}`;
  statusText.textContent = message;
}

async function testConnection() {
  if (!serverUrl.value.trim()) {
    setStatus("error", "Enter a server URL");
    return;
  }

  connected = false;
  continueButton.disabled = true;
  testButton.disabled = true;
  setStatus("checking", "Checking server...");

  try {
    const response = await fetch(serverUrl.value, {
      method: "GET",
      mode: "cors",
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    connected = true;
    continueButton.disabled = false;
    setStatus("success", "Connected");
  } catch (error) {
    setStatus("error", "Connection failed");
  } finally {
    testButton.disabled = false;
  }
}

testButton.addEventListener("click", testConnection);

serverUrl.addEventListener("input", () => {
  connected = false;
  continueButton.disabled = true;
  setStatus("", "Not connected");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();

  if (connected) {
    setStatus("success", "Setup complete");
  }
});
