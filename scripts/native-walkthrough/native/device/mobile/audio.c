#include <aaudio/AAudio.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static AAudioStream *stream;
static short *samples;
static int frames, cursor;
static aaudio_data_callback_result_t output(AAudioStream *s, void *ctx, void *dst, int32_t n) {
    int remaining=frames-cursor;
    int count=remaining<n?remaining:n;
    memcpy(dst,samples+cursor,count*sizeof(short));
    memset((short*)dst+count,0,(n-count)*sizeof(short));
    cursor+=count;
    return count<n?AAUDIO_CALLBACK_RESULT_STOP:AAUDIO_CALLBACK_RESULT_CONTINUE;
}
int guideLoad(const char *path) {
    if(stream){AAudioStream_requestStop(stream); AAudioStream_close(stream); stream=NULL;}
    free(samples);samples=NULL;
    FILE *f=fopen(path,"rb");if(!f)return 0;
    fseek(f,0,SEEK_END);long size=ftell(f);rewind(f);
    if(size<44 || size>8388608){fclose(f);return 0;}
    char header[44];if(fread(header,1,44,f)!=44 || memcmp(header+36,"data",4)!=0){fclose(f);return 0;}
    samples=malloc(size-44);if(!samples){fclose(f);return 0;}
    frames=fread(samples,2,(size-44)/2,f);fclose(f);cursor=0;
    AAudioStreamBuilder *b=NULL;
    if(AAudio_createStreamBuilder(&b)!=AAUDIO_OK)return 0;
    AAudioStreamBuilder_setFormat(b,AAUDIO_FORMAT_PCM_I16);
    AAudioStreamBuilder_setChannelCount(b,1);
    AAudioStreamBuilder_setSampleRate(b,24000);
    AAudioStreamBuilder_setDataCallback(b,output,NULL);
    int result=AAudioStreamBuilder_openStream(b,&stream);
    AAudioStreamBuilder_delete(b);
    return result==AAUDIO_OK?frames/24:0;
}
int guidePlay(int play) {
    if(!stream)return 0;
    if(!play){AAudioStream_requestPause(stream);return 1;}
    return AAudioStream_requestStart(stream)==AAUDIO_OK;
}
