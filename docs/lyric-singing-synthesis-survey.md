# 가사 가창 합성 조사 메모 (구현하지 않음)

- 조사일: 2026-12-06 (웹 검색 결과 요약, 원문 전체는 읽지 못함)
- 상태: 사용자 결정으로 **실제 가사 부르기는 구현하지 않음**. 이 문서는 나중에 다시 검토할 때 쓰는 메모입니다.
- 수치·약관은 모두 검색 결과 조각 기준이며, 도입 전에 공식 페이지에서 다시 확인해야 합니다.

| 후보 | 방식 | 비용 | 상업 이용 | 지연 시간 | 앱 연동에 필요한 작업 |
|---|---|---|---|---|---|
| Synthesizer V Studio 2 Pro (Dreamtonics) | 데스크톱 오프라인 렌더링. 한국어 지원 | $99 영구 라이선스(Plugin Boutique 목록가) | 공식 보이스는 상업 이용 포함, 서드파티 보이스는 개별 약관 | 확인 필요 | 공개 API 정보 없음. 사전 렌더링한 음원을 앱에 넣는 방식만 가능해 보임 |
| ACE Studio | DAW 플러그인(VST3/AU/AAX). 영어·중국어·일본어·한국어 | 월 약 $20.73(Artist, 연 결제), 월 약 $27.50(Artist Pro) — 한국어 비교 글 기준, 정확한 가격은 확인 필요 | 보이스별 약관 확인 필요 | 확인 필요 | 공개 가창 API 정보 없음. 사전 렌더링 방식 |
| OpenUtau + DiffSinger 한국어 보이스뱅크 | 오픈소스 데스크톱 렌더러 | 소프트웨어 무료 | 보이스뱅크마다 다름(상업 이용 제한을 붙일 수 있는 라이선스 예가 있음) | 확인 필요 | 브라우저/ONNX 실행 가능 여부는 근거를 찾지 못함 |
| Supertone API | 서버 API, 한국어 TTS(말하기) | 확인 필요 | 확인 필요 | 확인 필요 | 검색 결과상 노래가 아니라 말하기 합성 |

근거를 찾지 못한 항목: VOCALOID 한국어 보이스뱅크, Google Cloud TTS의 가창, NNSVS, SOFA, 모든 후보의 지연 시간.

## 판단
- 브라우저에서 실시간으로 한국어 가사를 부르는 엔진은 이번 조사에서 근거 있는 후보를 찾지 못했습니다.
- 가사 음원이 필요해지면 데스크톱 도구로 곡마다 사전 렌더링해 정적 파일로 넣는 방식이 현실적인 후보입니다. 이 경우 보이스별 상업 이용 약관 확인이 선행되어야 합니다.

## 출처
- Dreamtonics Studio 2 안내: https://dreamtonics.com/?p=1945
- KVR Studio 2 Pro 출시 기사: https://www.kvraudio.com/news/dreamtonics-releases-synthesizer-v-studio-2-pro-63333
- Plugin Boutique Studio 2 Pro: https://www.pluginboutique.com/products/17506-Synthesizer-V-Studio-2-Pro
- Soundverse 한국어 보컬 합성 도구 글: https://www.soundverse.ai/blog/article/professional-ai-vocal-synthesis-tools-korean
- ACE Studio 보컬 신스 모델 문서: https://docs.acestudio.ai/product-wiki-ko/ai/voice-library/vocal-synth-models
- OpenUtau 보이스뱅크 개발 위키: https://github.com/stakira/OpenUtau/wiki/Voicebank-development
- Supertone API: https://www.supertone.ai/en/api
