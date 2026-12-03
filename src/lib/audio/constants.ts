/**
 * 임시값 - 소유자 확인 필요 (docs/ARCHITECTURE.md Open items: 최대 업로드 크기/길이 "확인 필요").
 * 호스팅 플랜과 무관하게 브라우저 메모리 사용량을 기준으로 잡은 가정값이며, 측정 근거는 없다.
 */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** 임시값 - 소유자 확인 필요. 디코드 후 오디오 길이 상한(초). */
export const MAX_DURATION_SEC = 300;

/** 분석용 디코드 샘플레이트(Hz). 디코더가 이 값으로 리샘플한다. */
export const DECODE_SAMPLE_RATE = 22050;

/** YIN 분석 파라미터. 값은 구현 선택이며 튜닝되지 않았다. */
export const ANALYSIS = {
  /** YIN 분석용 목표 샘플레이트(Hz). 정수 배 decimation으로 근접값을 사용한다. */
  targetRate: 11025,
  /** 적분 창 길이(샘플, 분석 샘플레이트 기준). */
  windowSize: 512,
  /** 프레임 간격(샘플, 분석 샘플레이트 기준). */
  hopSize: 128,
  minFreqHz: 80,
  maxFreqHz: 1000,
  /** CMND 값이 이 값 미만이면 유성음(voiced)으로 본다. */
  voicingThreshold: 0.15,
  /** 프레임 RMS가 이 값 미만이면 무음으로 본다. */
  rmsGate: 0.01,
  /** 중앙값 스무딩 창(프레임 수, 홀수). */
  medianWindow: 5,
  /** 노트 최소 길이(초). */
  minNoteSec: 0.08,
  /** 같은 음높이 노트 사이의 이 간격(초) 이하의 무음은 하나의 노트로 잇는다. */
  maxGapSec: 0.05,
  /** BPM 탐색 범위. */
  bpmMin: 70,
  bpmMax: 160,
} as const;
