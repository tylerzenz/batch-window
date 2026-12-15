// BW CPU block 1. Single-thread FP32. Synthetic hidden states and KV prefixes.
// One line per call: repetitions, prompt rows, cached prompt rows, decodes,
// then each decode's cached rows. Repetitions = 0 dumps outputs for a check.
#define _POSIX_C_SOURCE 200809L
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

enum { D=64, H=16, F=128, S=8, C=256, M=40 };
static float wq[D*D*3], wo[D*D], up[D*F], down[F*D], x[M*D];
static float kv[S][C][2*D], norm[M*D], qkv[M*3*D], att[M*D], y[M*D], ff[M*F], out[M*D];
static float prefix[S][C][2*D];
static volatile float sink;
static uint32_t seed=14367;

static void fill(float *a, size_t n, float scale) {
    for (size_t i=0; i<n; ++i) {
        seed=1664525u*seed+1013904223u;
        a[i]=scale*((int)(seed>>16)-32768);
    }
}

// Accumulate four rows with the same weights. Complete the tail one row at
// a time. This code deliberately does not rely on an external BLAS runtime.
static inline void linear(int n, int k, int m, const float *restrict a,
                          const float *restrict b, float *restrict z) {
    for (int i=0; i<n*m; ++i) z[i]=0;
    int i=0;
    for (; i+3<n; i+=4) {
        for (int t=0; t<k; ++t) {
            const float v0=a[i*k+t], v1=a[(i+1)*k+t], v2=a[(i+2)*k+t], v3=a[(i+3)*k+t];
            for (int j=0; j<m; ++j) {
                const float v=b[t*m+j];
                z[i*m+j]+=v0*v;
                z[(i+1)*m+j]+=v1*v;
                z[(i+2)*m+j]+=v2*v;
                z[(i+3)*m+j]+=v3*v;
            }
        }
    }
    for (; i<n; ++i)
        for (int t=0; t<k; ++t)
            for (int j=0; j<m; ++j)
                z[i*m+j]+=a[i*k+t]*b[t*m+j];
}

static void rms(int n, const float *a) {
    for (int i=0; i<n*D; i+=D) {
        float v=0;
        for (int j=0; j<D; ++j) v+=a[i+j]*a[i+j];
        float scale=1.0f/sqrtf(1e-5f+v/D);
        for (int j=0; j<D; ++j) norm[i+j]=scale*a[i+j];
    }
}

static void attention(int row, int slot, int past) {
    float logits[C];
    const float *q=qkv+row*3*D;
    for (int j=0; j<2*D; ++j) kv[slot][past][j]=q[D+j];
    for (int h=0; h<D; h+=H) {
        float peak=-INFINITY, sum=0;
        for (int t=0; t<=past; ++t) {
            float v=0;
            for (int j=0; j<H; ++j) v+=q[h+j]*kv[slot][t][h+j];
            logits[t]=v*.25f;
            if (logits[t]>peak) peak=logits[t];
        }
        for (int t=0; t<=past; ++t) sum+=(logits[t]=expf(logits[t]-peak));
        float *a=att+row*D+h;
        for (int j=0; j<H; ++j) a[j]=0;
        for (int t=0; t<=past; ++t) {
            const float weight=logits[t]/sum;
            for (int j=0; j<H; ++j) a[j]+=weight*kv[slot][t][D+h+j];
        }
    }
}

static void forward(int prompt, int prior, int decodes, const int *past) {
    int n=prompt+decodes;
    rms(n,x);
    linear(n,D,3*D,norm,wq,qkv);
    for (int i=0; i<decodes; ++i) attention(i,i,past[i]);
    for (int j=0; j<prompt; ++j) attention(decodes+j,decodes,prior+j);
    linear(n,D,D,att,wo,y);
    for (int i=0; i<n*D; ++i) y[i]+=x[i];
    rms(n,y);
    linear(n,D,F,norm,up,ff);
    for (int i=0; i<n*F; ++i) ff[i]/=1+expf(-ff[i]);
    linear(n,F,D,ff,down,out);
    for (int i=0; i<n*D; ++i) out[i]+=y[i];
}

static uint64_t now(void) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC,&t)) return 0;
    return (uint64_t)t.tv_sec*1000000000u+t.tv_nsec;
}

int main(void) {
    fill(wq,D*D*3,1.0f/262144); fill(wo,D*D,1.0f/262144);
    fill(up,D*F,1.0f/262144); fill(down,F*D,1.0f/262144);
    fill(x,M*D,1.0f/32768);
    for (int s=0; s<S; ++s)
        for (int i=0; i<C; ++i) fill(prefix[s][i],2*D,1.0f/32768);
    int reps,prompt,prior,d,past[S],read;
    while ((read=scanf("%d%d%d%d",&reps,&prompt,&prior,&d))!=EOF) {
        if (read!=4 || reps<0 || reps>31 || prompt<0 || prompt>32 || prior<0 ||
            prior>C-prompt || (!prompt && prior) || d<0 || d>S-(prompt>0) || !(prompt+d)) return 2;
        for (int i=0; i<d; ++i)
            if (scanf("%d",&past[i])!=1 || past[i]<0 || past[i]>=C) return 2;
        // Initialize the requested synthetic cache outside the timer. No
        // measurement can change the numerical inputs of another shape.
        for (int i=0; i<d; ++i) memcpy(kv[i],prefix[i],past[i]*sizeof kv[i][0]);
        if (prompt) memcpy(kv[d],prefix[d],prior*sizeof kv[d][0]);
        uint64_t times[31];
        for (int r=0; r<(reps?reps:1); ++r) {
            uint64_t start=now();
            forward(prompt,prior,d,past);
            uint64_t stop=now();
            if (!start || stop<=start) return 3;
            times[r]=stop-start;
            float sum=0;
            for (int j=0; j<(prompt+d)*D; ++j) sum+=out[j];
            if (!isfinite(sum)) return 4;
            sink=sum;
        }
        if (!reps) for (int i=0; i<(prompt+d)*D; ++i) printf("%.9g ",out[i]);
        for (int r=0; r<reps; ++r) printf("%llu ",(unsigned long long)times[r]);
        putchar('\n');
        fflush(stdout);
    }
    return 0;
}
