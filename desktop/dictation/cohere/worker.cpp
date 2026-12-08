// Resident Cohere Transcribe worker (transcribe.cpp). stdin: u32 byte length +
// mono 16 kHz PCM WAV. stdout: one bounded JSON object per line. Audio and
// transcripts never touch disk; the library has no network access.
#include "transcribe.h"
#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>
#include <thread>
#include <vector>
#ifdef _WIN32
#include <windows.h>
#include <fcntl.h>
#include <io.h>
#else
#include <unistd.h>
#endif

static std::string json_string(const std::string & value) {
    std::string out="\"";
    for(unsigned char c:value){
        if(c=='"'||c=='\\'){out+='\\';out+=c;}
        else if(c<32){char escaped[7];std::snprintf(escaped,sizeof(escaped),"\\u%04x",c);out+=escaped;}
        else out+=c;
    }
    return out+'"';
}
static uint32_t u32(const uint8_t * p){return uint32_t(p[0])|(uint32_t(p[1])<<8)|(uint32_t(p[2])<<16)|(uint32_t(p[3])<<24);}
static bool read_exact(void * data,size_t count){std::cin.read(static_cast<char *>(data),count);return size_t(std::cin.gcount())==count;}
static bool is_gpu(transcribe_device_type t){return t==TRANSCRIBE_DEVICE_TYPE_GPU||t==TRANSCRIBE_DEVICE_TYPE_IGPU;}
static void error(const char * message){std::cout<<"{\"type\":\"error\",\"error\":"<<json_string(message)<<"}"<<std::endl;}
static transcribe_status transcribe(transcribe_session * session,const std::vector<float> & audio){
    transcribe_run_params p;transcribe_run_params_init(&p);
    p.timestamps=TRANSCRIBE_TIMESTAMPS_NONE;
    // Dictation wants the clean style: no fillers, false starts or stutters.
    p.transcript_style=TRANSCRIBE_TRANSCRIPT_STYLE_CLEAN;
    p.language=nullptr; // Auto mode covers all 14 supported languages.
    return transcribe_run(session,audio.data(),int(audio.size()),&p);
}
static int run(const std::string & model_path) {
    transcribe_log_set(nullptr,nullptr);
    bool gpu_identified=false;
    for(int i=0;i<transcribe_device_count();i++){
        transcribe_device_info info;transcribe_device_info_init(&info);
        if(transcribe_device_get_info(transcribe_device_get(i),&info)==TRANSCRIBE_OK&&is_gpu(info.device_type))gpu_identified=true;
    }
    transcribe_model_load_params load;transcribe_model_load_params_init(&load);
    load.backend=TRANSCRIBE_BACKEND_AUTO; // GPU when this build and machine have one.
    transcribe_model * model=nullptr;
    if(transcribe_model_load_file(model_path.c_str(),&load,&model)!=TRANSCRIBE_OK||!model){error("The model could not load.");return 2;}
    transcribe_session * session=nullptr;
    if(transcribe_session_init(model,nullptr,&session)!=TRANSCRIBE_OK||!session){transcribe_model_free(model);error("The model could not load.");return 2;}
    transcribe_device_info info;transcribe_device_info_init(&info);
    const bool described=transcribe_device_get_info(transcribe_model_device(model),&info)==TRANSCRIBE_OK;
    const bool accelerated=described&&is_gpu(info.device_type);
    // Allocate the graph and compile GPU kernels while the UI says Loading.
    if(transcribe(session,std::vector<float>(16000,0.0f))!=TRANSCRIBE_OK){
        transcribe_session_free(session);transcribe_model_free(model);
        error(accelerated?"The GPU model could not initialize.":"The model could not initialize.");return 2;
    }
    std::string backend="CPU",device="CPU";
    if(accelerated){
        backend=info.kind?info.kind:"GPU";if(!backend.empty())backend[0]=char(std::toupper(static_cast<unsigned char>(backend[0])));
        device=info.description&&*info.description?info.description:(info.name?info.name:"GPU");
    }
    std::cout<<"{\"type\":\"ready\",\"backend\":"<<json_string(backend)<<",\"device\":"<<json_string(device)<<",\"gpu\":"<<(accelerated?"true":"false")<<",\"gpu_identified\":"<<(gpu_identified?"true":"false")<<"}"<<std::endl;
    while(true){
        uint8_t header[4];if(!read_exact(header,4))break;const uint32_t count=u32(header);
        if(count<44||count>1920044)break;std::vector<uint8_t> bytes(count);if(!read_exact(bytes.data(),count))break;
        if(std::memcmp(bytes.data(),"RIFF",4)||std::memcmp(bytes.data()+8,"WAVEfmt ",8)||std::memcmp(bytes.data()+36,"data",4)||u32(bytes.data()+24)!=16000||u32(bytes.data()+40)!=count-44||(count-44)%2)break;
        std::vector<float> audio((count-44)/2);double energy=0;
        for(size_t i=0;i<audio.size();i++){const auto sample=int16_t(uint16_t(bytes[44+i*2])|(uint16_t(bytes[45+i*2])<<8));audio[i]=sample/32768.0f;energy+=audio[i]*audio[i];}
        // Matches the other workers: silence and sub-20 ms clips are empty text.
        if(audio.size()<320||energy/audio.size()<0.0000004){std::cout<<"{\"type\":\"transcript\",\"text\":\"\"}"<<std::endl;continue;}
        const auto status=transcribe(session,audio);
        // A truncated piece still carries every token decoded before the cap.
        if(status!=TRANSCRIBE_OK&&status!=TRANSCRIBE_ERR_OUTPUT_TRUNCATED){error("Local transcription failed.");continue;}
        const char * result=transcribe_full_text(session);std::string text=result?result:"";
        const auto first=text.find_first_not_of(' ');text=first==std::string::npos?"":text.substr(first);
        if(text.size()>64000)error("The transcript exceeded the message limit.");
        else std::cout<<"{\"type\":\"transcript\",\"text\":"<<json_string(text)<<"}"<<std::endl;
    }
    transcribe_session_free(session);transcribe_model_free(model);return 0;
}
#ifdef _WIN32
int wmain(int argc,wchar_t ** argv){
    if(argc!=2)return 1;_setmode(_fileno(stdin),_O_BINARY);_setmode(_fileno(stdout),_O_BINARY);
    const int size=WideCharToMultiByte(CP_UTF8,0,argv[1],-1,nullptr,0,nullptr,nullptr);if(size<=1)return 1;
    std::string model(size,'\0');WideCharToMultiByte(CP_UTF8,0,argv[1],-1,model.data(),size,nullptr,nullptr);model.pop_back();
    try{return run(model);}catch(...){return 3;}
}
#else
int main(int argc,char ** argv){
    if(argc!=2)return 1;
    const auto parent=getppid();
    // A Unix app closing or crashing must release a model even during inference.
    std::thread([parent]{while(getppid()==parent)std::this_thread::sleep_for(std::chrono::milliseconds(250));std::_Exit(0);}).detach();
    try{return run(argv[1]);}catch(...){return 3;}
}
#endif
