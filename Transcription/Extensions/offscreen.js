let mediaStream;
let audioContext;
let recorderNode;

// Listen for messages from the service worker
chrome.runtime.onMessage.addListener(async (message) => {
  if (message.type === 'start-capture') {
    startCapture(message.targetId);
  } else if (message.type === 'stop-capture') {
    stopCapture();
  }
});

async function startCapture(streamId) {
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId,
        }
      },
      video: false
    });

    console.log('Audio stream obtained successfully.');

    audioContext = new AudioContext();

    await audioContext.audioWorklet.addModule('recorder-processor.js');

    const source = audioContext.createMediaStreamSource(mediaStream);

    recorderNode = new AudioWorkletNode(audioContext, 'recorder-processor');

    recorderNode.port.onmessage = (event) => {
      const audioData = event.data;
      const audioChunk = new Int16Array(audioData.length);
      for (let i = 0; i < audioData.length; i++) {
        audioChunk[i] = Math.min(1, audioData[i]) * 0x7fff;
      }
      
      chrome.runtime.sendMessage({ type: 'audio-data', chunk: audioChunk.buffer });
    };

    source.connect(recorderNode);
    recorderNode.connect(audioContext.destination);

    console.log('Recording started successfully.');
    // Send a success message back to the service worker
    chrome.runtime.sendMessage({ type: 'capture-started' });

  } catch (error) {
    console.error('Error during offscreen capture:', error);
    let errorMessage = 'An unknown error occurred during audio capture.';
    if (error instanceof DOMException) {
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
        errorMessage = 'Permission denied. Please allow audio capture.';
      } else if (error.name === 'NotFoundError') {
        errorMessage = 'No audio source found on the active tab.';
      }
    }
    // Send a failure message back to the service worker
    chrome.runtime.sendMessage({ action: 'updateTranscript', text: `Error: ${errorMessage}` });
    chrome.runtime.sendMessage({ type: 'capture-failed' });
  }
}


function stopCapture() {
  if (mediaStream) {
    mediaStream.getTracks().forEach(track => track.stop());
    mediaStream = null;
  }
  if (audioContext) {
    audioContext.close();
    audioContext = null;
  }
  if (recorderNode) {
    recorderNode.disconnect();
    recorderNode = null;
  }
  console.log('Recording stopped.');
}