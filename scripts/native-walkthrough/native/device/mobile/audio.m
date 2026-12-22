#import <AVFoundation/AVFoundation.h>
// One player for the tour only. The calling isolate pauses it on lifecycle changes.
static AVAudioPlayer *player;
int guideLoad(const char *path) {
    [player stop];
    player = [[AVAudioPlayer alloc] initWithContentsOfURL:[NSURL fileURLWithPath:[NSString stringWithUTF8String:path]] error:nil];
    [player prepareToPlay];
    return (int)(player.duration * 1000);
}
int guidePlay(int play) {
    if (play) return [player play] ? 1 : 0;
    [player pause];
    return 1;
}
