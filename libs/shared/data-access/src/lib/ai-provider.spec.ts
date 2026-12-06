import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { AiQualityReport, MediaItem } from '@ops/shared/domain';
import { AiProvider } from './ai-provider';

class FakeAiProvider extends AiProvider {
  suggestMetadata() {
    return of([]);
  }
  assessQuality(item: MediaItem) {
    const report: AiQualityReport = {
      mediaId: item.id,
      score: 100,
      issues: [],
      recommendedFixes: [],
    };
    return of(report);
  }
}

describe('AiProvider', () => {
  it('can be swapped via DI without consumers knowing the implementation', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: AiProvider, useClass: FakeAiProvider }],
    });
    const provider = TestBed.inject(AiProvider);

    expect(provider).toBeInstanceOf(FakeAiProvider);
    expect(
      await firstValueFrom(provider.suggestMetadata({} as MediaItem)),
    ).toEqual([]);
    expect(
      (await firstValueFrom(provider.assessQuality({ id: 'm1' } as MediaItem)))
        .mediaId,
    ).toBe('m1');
  });
});
