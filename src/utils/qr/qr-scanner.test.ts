import { afterEach, expect, it, vi } from 'vitest';
import QrScanner from './qr-scanner';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

it('scans a replacement stream on the same video after the initial play() rejects', async () => {
	vi.useFakeTimers();
	vi.stubGlobal(
		'Worker',
		class {
			postMessage() {}
		},
	);
	const video = document.createElement('video');
	video.srcObject = {} as MediaStream;
	video.play = vi.fn().mockRejectedValue(new DOMException('Playback blocked', 'NotAllowedError'));
	video.pause = vi.fn();
	const requestFrame = vi.fn<HTMLVideoElement['requestVideoFrameCallback']>().mockReturnValue(1);
	video.requestVideoFrameCallback = requestFrame;
	const scan = vi.spyOn(QrScanner, 'scanImage').mockRejectedValue(QrScanner.NO_QR_CODE_FOUND);
	const scanner = new QrScanner(video, vi.fn(), { returnDetailedScanResult: true });

	try {
		await expect(scanner.start()).rejects.toMatchObject({ name: 'NotAllowedError' });
		expect(requestFrame).not.toHaveBeenCalled();

		// react-webcam replaces the stream without QRCodeScanner calling start() again.
		video.srcObject = {} as MediaStream;
		Object.defineProperties(video, {
			paused: { value: false },
			readyState: { value: HTMLMediaElement.HAVE_CURRENT_DATA },
		});
		video.dispatchEvent(new Event('play'));
		expect(requestFrame).toHaveBeenCalledOnce();
		const [onFrame] = requestFrame.mock.calls[0];
		await onFrame(0, {} as VideoFrameCallbackMetadata);
		expect(scan).toHaveBeenCalledWith(video, expect.any(Object));
	} finally {
		scanner.destroy();
		await Promise.resolve();
	}
});
